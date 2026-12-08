// Runs git on the host.

import { spawn } from "node:child_process"
import { stripVTControlCharacters } from "node:util"

import { createByteSink } from "./byte-sink"

interface GitRunOptions {
  signal?: AbortSignal
  /** Exit codes that mean success, such as 1 for `git diff --no-index` with differences. */
  okExitCodes?: readonly number[]
  /** The standard input of git, such as pathspecs for `--pathspec-from-file=-`; without it, git reads none. */
  input?: string
}

interface GitBufferOptions extends GitRunOptions {
  /** The most bytes of output to read; a larger output fails with {@link GitOutputTooLargeError}. */
  maxOutputBytes?: number
}

/** A git run that failed with an exit code it does not treat as success. */
export class GitError extends Error {
  constructor(
    readonly args: readonly string[],
    readonly exitCode: number,
    readonly stderr: string,
  ) {
    super(`git ${args.join(" ")} failed with exit code ${exitCode}: ${stderr.trim()}`)
    this.name = "GitError"
  }
}

/** A git run whose output exceeded its byte limit. */
export class GitOutputTooLargeError extends Error {
  constructor(readonly args: readonly string[]) {
    super(`git ${args.join(" ")} printed more output than allowed`)
    this.name = "GitOutputTooLargeError"
  }
}

const defaultMaxOutputBytes = 8 * 1024 * 1024

/** Whether git runs as the leader of its own process group, which POSIX systems support. */
const isProcessGroupLeader = process.platform !== "win32"

/** The most bytes of standard error that a failure reports. */
export const maxStderrBytes = 64 * 1024

/**
 * Runs git in `cwd` and passes its standard output to `onOutput` chunk by chunk.
 *
 * When `onOutput` returns false, git is stopped and the run succeeds whatever git's exit.
 * When `signal` aborts, git is stopped, on POSIX systems with the processes of its process group, such as hooks, and the run rejects with the signal's reason.
 * It rejects with {@link GitError} on an exit code outside `okExitCodes`.
 */
export function streamGit(
  cwd: string,
  args: readonly string[],
  onOutput: (chunk: Buffer) => boolean,
  options: GitRunOptions = {},
) {
  const { signal, okExitCodes = [0], input } = options
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason)
      return
    }
    const child = spawn("git", args, {
      cwd,
      // Its own process group, which `stop` ends as a whole, as Ctrl+C in a terminal does; Windows has no process groups.
      detached: isProcessGroupLeader,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        // Reads must not take the index lock that agents' own git commands need.
        GIT_OPTIONAL_LOCKS: "0",
        // English messages, which findRepositoryRoot matches.
        LC_ALL: "C",
        // A failure rather than a wait for a password that nobody can type: git runs without a terminal.
        GIT_TERMINAL_PROMPT: "0",
        // Pathspecs mean what the plugin writes, whatever the host's settings: these would make `:(literal)` miss or match other names.
        GIT_LITERAL_PATHSPECS: undefined,
        GIT_GLOB_PATHSPECS: undefined,
        GIT_NOGLOB_PATHSPECS: undefined,
        GIT_ICASE_PATHSPECS: undefined,
      },
    })
    // Stops git and the processes it started, such as hooks and transport helpers, which outlive a stop of git alone.
    const stop = () => {
      if (!isProcessGroupLeader || child.pid === undefined) {
        child.kill()
        return
      }
      try {
        process.kill(-child.pid, "SIGTERM")
      } catch {
        // The group has already exited.
      }
    }
    const onAbort = () => {
      stop()
      reject(signal?.reason)
    }
    signal?.addEventListener("abort", onAbort, { once: true })
    let isStopped = false
    child.stdout.on("data", (chunk: Buffer) => {
      if (isStopped || onOutput(chunk)) return
      isStopped = true
      stop()
    })
    const stderr = createByteSink(maxStderrBytes)
    child.stderr.on("data", (chunk: Buffer) => stderr.write(chunk))
    // git may exit before it reads all the input, such as on a locked index; its exit status reports that, so only another failure of the pipe rejects.
    child.stdin.on("error", (error: NodeJS.ErrnoException) => {
      if (error.code !== "EPIPE") reject(error)
    })
    // Closes stdin after the input, if any: an open stdin would hang a command that reads it, such as `git diff --no-index` given `-`.
    child.stdin.end(input)
    child.on("error", reject)
    child.on("close", (code, killSignal) => {
      signal?.removeEventListener("abort", onAbort)
      if (isStopped || (code !== null && okExitCodes.includes(code))) resolve()
      else if (code !== null) reject(new GitError(args, code, stderr.toBuffer().toString()))
      else reject(new Error(`git ${args.join(" ")} was stopped by ${killSignal}`))
    })
  })
}

/** Runs git in `cwd` and returns its raw standard output. */
export async function runGitBuffer(
  cwd: string,
  args: readonly string[],
  options: GitBufferOptions = {},
) {
  const { maxOutputBytes = defaultMaxOutputBytes, ...runOptions } = options
  const chunks: Buffer[] = []
  let bytes = 0
  await streamGit(
    cwd,
    args,
    chunk => {
      bytes += chunk.length
      chunks.push(chunk)
      return bytes <= maxOutputBytes
    },
    runOptions,
  )
  if (bytes > maxOutputBytes) throw new GitOutputTooLargeError(args)
  return Buffer.concat(chunks)
}

/** Runs git in `cwd` and returns its standard output, decoded as UTF-8. */
export async function runGit(cwd: string, args: readonly string[], options: GitBufferOptions = {}) {
  return (await runGitBuffer(cwd, args, options)).toString("utf8")
}

/** Returns git's output as the frontend shows it: without the colors that tools such as lefthook print even into a pipe, which would show as text, and without surrounding blank lines. */
export function toShownOutput(output: string) {
  return stripVTControlCharacters(output).trim()
}

/** Returns the root of the repository that contains `cwd`, or null when `cwd` is not inside one; other git failures reject. */
export async function findRepositoryRoot(cwd: string, signal?: AbortSignal) {
  try {
    const output = await runGit(cwd, ["rev-parse", "--show-toplevel"], { signal })
    // Only the newline git appends: a directory name may end with spaces.
    return output.replace(/\n$/, "")
  } catch (error) {
    if (
      error instanceof GitError &&
      error.exitCode === 128 &&
      error.stderr.includes("not a git repository")
    )
      return null
    throw error
  }
}
