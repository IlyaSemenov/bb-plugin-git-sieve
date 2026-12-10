# Showing the original path of a renamed or copied file

In a narrow list, showing where a renamed or copied file came from leaves less room for its name.

## Chosen design

- The header of the file's diff shows the original path on a line of its own under the path, after the words `Renamed from`, or `Copied from` for a copy, in smaller and dimmer text.
  The words are fainter than the original path, so that they do not read as a part of it.
- The file's row in a list shows its name and the badge of its change only.

## Alternatives

- **In the file's row of the list, after its name.**
  It shows where every renamed file came from at a glance, without selecting the file.
  But a list is as narrow as half of the side panel, so the original path takes the width from the name, and both get cut.
- **In the header of the diff above the path, as `old →`.**
  It reads in the order of the rename.
  But putting the original path first moves the current path to the second line.
- **In the header of the diff on the line of the path, as `old → new`.**
  The header stays one line high.
  But the two paths share the width of a narrow panel, so each gets cut where a line of its own would show it whole.
- **A left arrow or the word `from` alone in place of the words, as `← old` or `from old`.**
  Either takes less width, and suits a rename and a copy alike.
  But neither says what happened to the file, and a left arrow also reads as a way back, as in navigation.
- **The words in a text color of the theme at full strength, beside the original path as it is or in the color of the main text.**
  The words reach the contrast that accessibility guidelines ask of text.
  But beside the path as it is, they come close to it in color and read as a part of it.
  And the color of the main text gives the line a weight that it should not have: where the file came from is secondary to the file itself.
