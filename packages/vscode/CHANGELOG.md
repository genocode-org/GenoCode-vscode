# Changes

## 0.17.6

- A creature can use a built-in name, such as `wave` or `white`, for its own gene, variable, part,
  function or pattern, and its own then wins.
- Knows `gene seed = 42`, which picks a creature's random numbers.
- Blending with white, grey or black keeps the hue of the other colour, so some creatures change
  colour slightly.
- Warns about a `texture` that only a stroke is laid with, because strokes don't show textures.
- Uses GenoCode core 0.15.0, render 0.18.0 and controls 0.8.0.
- Updates two libraries, minimatch and parse5, to fix security warnings.

## 0.17.5

- Formatting writes every variant with one gene per line, however few genes it sets.
- Uses GenoCode core 0.14.2.

## 0.17.4

- Knows `camera`, which puts the camera where the turtle is, looking at the focus point: it's
  coloured, hovering over it explains it, and the preview shows the creature from its own camera.
  Dragging still turns the view, and resetting the view goes back to the creature's camera.
- Uses GenoCode core 0.14.0, render 0.17.0 and controls 0.7.0.

## 0.17.3

- Knows the turning words `turn up`, `turn down`, `turn left`, `turn right`, `roll left` and
  `roll right`: they're coloured, the preview draws them, and hovering over them explains them.
  `pitch`, `yaw` and `roll` work as before.
- Uses GenoCode core 0.13.2.

## 0.17.2

- Uses version 12 of the VS Code language client, which brings fixes for two security warnings
  in the glob-pattern library it uses. Nothing changes in how the extension works.
- The README now explains kits.

## 0.17.1

- Knows `shuffle variants`, the creature line that makes Morph and Dance show the variants in a
  random order: no more error on it, and hovering over it explains it.
- Uses GenoCode core 0.13.0, render 0.16.0 and controls 0.6.0.

## 0.17.0

- Put a part in a kit: with the cursor in one of a creature's own parts, the light bulb offers
  "Put tentacle in a kit…". Pick one of your kits or name a new one: the part moves there, with
  the creature's own functions it calls, and the creature uses it from the kit. It only moves when
  the creature still looks just the same.
- Uses GenoCode core 0.12.2.

## 0.16.0

- Saving a creature writes the version of each kit part, function, pattern or gene it uses on its
  `use` line (`use Sea tentacle 1`), so a later change to the kit can't change it.
- Saving a kit that other files use keeps the old code of what they use, and your change becomes
  the item's next version. A message says what was kept and for whom. Files that use the kit
  without naming versions get them first, from the kit as it was.
- When a kit has a newer version of something a creature uses, a note on the `use` line says so,
  and the light bulb updates it.
- Uses GenoCode core 0.12.1.

## 0.15.0

- Kits: a creature that says `use Sea` takes parts, functions, patterns and genes from the kit
  `Sea`. The extension finds it as `Sea.genie` in the creature's folder, then in a `kits` folder
  beside it, using an open kit's text before it's saved. Errors, hover help and the preview all
  use it, and the preview shows controls for the kit's genes. Editing a kit checks and redraws the
  creatures open beside it.
- `kit`, `use` and `version` are coloured where they're used for kits, and stay ordinary names
  elsewhere.
- Uses GenoCode core 0.12.0, render 0.15.0 and controls 0.5.0.

## 0.14.7

- The preview draws a stroke whose points step sideways along the turtle (such as with
  `move (1, 0, 0)`). Before, a straight stroke laid that way didn't show at all.
- Uses GenoCode render 0.14.1.

## 0.14.6

- No changes to the extension. It is now published to Open VSX with trusted publishing, so no
  long-lived token is kept.

## 0.14.5

- A new `music` value, `position`: how many seconds into the song it is, with hover help and
  completion after `music.`. A creature can use it to tell a story that follows the song, whenever
  the dance started.
- Uses GenoCode core 0.11.11 and render 0.14.0.

## 0.14.4

- The Marketplace page mentions tidy pasting: code pasted into a `.genie` file comes in with one
  space between things, and the paste menu still offers the text as it was copied.

## 0.14.3

- The Marketplace page mentions more of what the preview does: it follows the cursor into a
  variant's block, and has buttons to turn the creature to any side. It also points VSCodium users
  to Open VSX and says how other editors can use the language server.

## 0.14.2

- Two new `music` values follow the singing, with hover help and completion after `music.`:
  `words` rises while a line of the song is being sung, and `chorus` while a line the song keeps
  coming back to is sung. The GenoCode app works them out from the song's timed words; in the
  preview, try them with their "Try inputs" sliders.
- Uses GenoCode core 0.11.9.

## 0.14.1

- The preview's "Try inputs" shows every name whole: the longer ones, such as `music.bass_hit`,
  were cut off and ran under their sliders.

## 0.14.0

- Creatures can hear much more of the music. Fourteen new `music` values join the loudness and
  hits, each with hover help and completion after `music.`:
  - its mood: `tempo`, `energy`, `bright` and `rough`;
  - its notes: `note` and `key` (hues, to use straight in a colour, as in
    `colour hsv(music.note, 1, 1)`), `clear`, `major` and `pitch`;
  - where the song is going: `quiet`, `build`, `drop` and `change`;
  - `balance`, the side the sound comes from.
- The preview's "Try inputs" sliders cover each new value over its own range.
- Uses GenoCode core 0.11.8 and controls 0.4.1.

## 0.13.2

- The preview takes less time to show each new build, so morphing is smoother, most of all for
  creatures with many shapes or many textures.
- Uses GenoCode render 0.13.6.

## 0.13.1

- The preview builds strokes about four times faster, on the graphics card, so creatures with
  strokes move more smoothly.
- Pattern code is checked more strictly before it runs, so a shared creature can't run anything
  but its own pattern.
- Uses GenoCode core 0.11.7 and render 0.13.5.

## 0.13.0

- New word **`upright`** for a dance's `spin` line: `spin follows x … upright` keeps the creature
  the right way up, turning only round its up axis, so a tree or a building never tips over. It's
  coloured like `drops` and `rises`, and hover help explains it.
- Creatures build about a third faster, so the preview moves more smoothly for creatures that
  change with time or music.
- Uses GenoCode core 0.11.6.

## 0.12.0

- New statement **`stroke { … }`**: draws one smooth tube instead of separate shapes. Each `lay`
  inside adds a point the tube passes through, as wide as the shape would have been, and its
  colour blends smoothly along it. The preview draws strokes, the word is coloured like `lay` and
  `reshape`, and hover help links to section 12.1 of the language guide.
- Hover help can link to section 11.9 of the language guide, common surprises.
- Uses GenoCode core 0.11.5 and render 0.13.4.

## 0.11.0

- New statement **`focuspoint`**: marks where the turtle is as the creature's middle. The preview's
  camera looks at it, and it's coloured like `lay` and `reshape`. Hover help links to the new
  section 11.8 of the language guide.
- Uses GenoCode core 0.11.4 and render 0.13.3.

## 0.10.2

- The preview keeps the camera where it is while morphing. A member that grows a very big shape,
  such as Star's member_11, no longer leaves the rest of the morph zoomed out. Changing the code or
  a gene so that the creature grows round the camera still frames it afresh.
- Uses GenoCode render 0.13.2.

## 0.10.1

- The Marketplace page says what GenoCode is for: growing generative art creatures. New tags for
  creative coding, 3D and procedural art.

## 0.10.0

- **Paste** into a `.genie` file puts one space between things, as in the GenoCode app:
  indentation, strings and comments stay as they are. The paste widget's **Paste as text** gives
  back exactly what was copied.
- Needs VS Code 1.97 or later.

## 0.9.1

- **Format Document** puts one space between things: genes, variant settings and dance lines are
  no longer lined up in columns, and a comment at the end of a line sits one space after the code.
  Spaces you type yourself are left as they are until you format.
- The preview frames a creature again when it grows round the camera, such as a big creature
  pasted over a small one, instead of showing nothing.
- Uses GenoCode core 0.11.3 and render 0.13.1.

## 0.9.0

- **Make a variant…** under the genes in the preview: once you've changed some genes since the
  file was saved, it asks for a name and puts the new values into a new variant, setting the
  creature's own genes back. With a variant on show, it copies that variant as it is now, and a
  variant that was in the saved file goes back to how it was.
- **New variant…** at the end of the variant menu makes an empty variant, for the gene controls to
  fill in. The menu now shows for any creature with genes.
- Uses GenoCode core 0.11.1.

## 0.8.1

- GenoCode 0.11: when a pattern written in GenoCode is mixed with another, the preview blurs it
  after the mixing, as it does the built-in kinds, so both patterns are softened. Hover help and
  the language guide follow version 0.11 of the language.

## 0.8.0

- **Morph** in the preview: the bar under the creature has a Morph button that blends the
  creature into each of its variants in turn, the way the GenoCode app's Morph does. A creature
  without variants morphs through five mutants of itself. Play/Pause and a slider set how many
  seconds each blend takes. The genes show their values as they change, and can be edited again
  once Morph is off. Editing the code while it morphs carries on from the same place.

## 0.7.0

- The preview has the GenoCode app's new look, in your theme's colours. The creature fills its
  side, with its name on a small card at the top left. The six side buttons are now one camera
  button with a **Look from** menu and **Start the view again** (which replaces Reset view).
- The variant menu floats in a bar under the creature, shown only for creatures with variants.
- The genes have a count in their heading, show a long value in full on hover, and fold the time
  and music sliders under **Try inputs**.

## 0.6.2

- Uses GenoCode 0.10.1: corrected language guide, a clearer message when a pattern block uses
  something from outside it, and new Marbled (Flowerball) and Swirled (Starfish) variants.
- Help links and the README point at GenoCode's new address, https://genocode.piorek.co.za/.

## 0.6.1

- Uses GenoCode 0.10.0. The new `breed off` line (a creature whose children don't keep its look)
  is coloured, explained on hover and checked.

## 0.6.0

- The preview edits variants. While a variant is shown, moving a gene's control writes the new
  value into the variant's block, adding a line for a gene it didn't set. The genes the variant
  sets itself are marked, and ↺ takes one back to the creature's own value.
- The preview follows the cursor: in a variant's block it shows that variant, and on a gene's line
  the creature itself. Picking a variant in the preview's menu moves the cursor to its block.
- Front, Back, Left, Right, Top and Bottom buttons in the preview, as in the app. Picking another
  variant frames it afresh, from the side last chosen, instead of keeping the last one's zoom.

## 0.5.2

- Uses GenoCode 0.9.4. The preview's ball for pattern files now comes from GenoCode itself, the
  same one the app and the command line draw. Nothing you see changes.

## 0.5.1

- Hover help, completion, errors, go to definition and rename follow the file as it's edited.
  Since 0.1.0 they kept using the file as it was when it was opened, so after an edit they
  could describe the wrong word, or show errors that had already been fixed.
- Help on hover for pattern code: `pattern`, `picture` and `value`, the pixel's `x`, `y`, `r`
  and `a`, and your own pattern names. Completion inside a pattern block offers the pattern's
  names, not the creature's.

## 0.5.0

- Patterns written in GenoCode (GenoCode 0.9): pattern files (`pattern Ripples`) and
  `pattern Ripples { … }` blocks in creatures. `picture`, `value` and the picture functions
  (`clouds`, `blur`, `zoom_blur`, `stretch`, `power`) are coloured, with help on hover and
  completion, and patterns appear in the outline with their genes.
- The preview shows a pattern file as a ball wearing it, with a control for each of its genes, and
  draws creatures that wear their own patterns.
- Renaming a pattern renames it in variants' full gene names too, and warns that they change.
- Help links reach the guide's new sections, such as Lists, Pictures and Your own patterns.

## 0.4.0

- A live 3D preview beside the editor (GenoCode: Open Preview to the Side, Ctrl+K V, or the
  preview button above the editor). It draws the creature as you type and follows the active
  `.genie` file. Each gene has a control: dragging shows the change at once, and letting go
  writes the new value into the code. Variants can be shown from a menu, and creatures that read
  time or music get sliders for them.

## 0.3.0

- Colour swatches beside colours written out in full (`hsv(…)`, `rgb(…)`, hex colours and
  colour names), with VS Code's colour picker. A picked colour is written back the way the colour
  was written.

## 0.2.0

- Go to definition (F12, or Ctrl+click), find all references (Shift+F12) and highlighting of a
  name's other uses, for genes, parts, functions and variables.
- Rename (F2) everywhere, gene names in variants included. Names that are keywords, built in,
  already used, or that would hide another name are refused. Renaming a gene, or a part with
  genes, asks first, since other creatures match genes by their full names.

## 0.1.1

- Hover help links to the language guide where it really is, so the links open the right section.
- Hover help for dance effect lines (`morph follows …`, `speed`, `settle` and the rest).

## 0.1.0

- First release: colours, errors as you type, help on hover, completion, formatting, outline and
  folding for `.genie` files.
