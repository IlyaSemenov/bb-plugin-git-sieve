import { expect, test } from "vitest"

import { toPatchRevision } from "./patch-revision"

const rename =
  "diff --git a/a.txt b/b.txt\nsimilarity index 90%\nrename from a.txt\nrename to b.txt\n"

test("returns the line that names the contents of both sides", () => {
  expect(
    toPatchRevision(
      `${rename}index 5626abf..f719efd 100644\n--- a/a.txt\n+++ b/b.txt\n@@ -1 +1 @@\n-index 1\n+index 2\n`,
    ),
  ).toBe("index 5626abf..f719efd 100644")
})

test("returns null for a rename without changes", () => {
  expect(toPatchRevision(rename.replace("90%", "100%"))).toBeNull()
})
