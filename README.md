# Half a horse

You draw half an animal. A friend draws the other half without seeing yours. Then a tiny AI has to say what it is.

**Play it here:** https://impriyansh.github.io/Half-a-Horse/

![Three phones. One person draws the left half of a horse and a friend draws the right half. Both of them drew the head. The AI says this is a dragon.](docs/how-it-looks.png)

There's no app and no sign-up, and your drawing isn't uploaded anywhere.

## How to play

1. Draw your half. You're told which end you get, so you don't both draw a tail.
2. Send the link to a friend. All they see is which half is theirs.
3. They draw it, the two halves slide together, and the AI makes up its mind.
4. They send the finished one back, so you can see it too.

Is your friend sitting next to you? Tap **Take turns here** and use one phone. No friend around? Tap
**Use a stranger's half** and you get one that somebody drew for a game by Google.

Or start with the horse below. Its left half is already there, and it's waiting for somebody to
[draw the other one](https://impriyansh.github.io/Half-a-Horse/#horse.left.PL8UJZNNTHXJV1HvFxft1l1bp3r5d7d9d9DJd4hBjB9aAGyo.yka).

## How it works

### The drawing is inside the link

There's no server. When you tap **Done**, the page turns your lines into a short piece of text and puts it at the
end of the link, after the `#`. The link above looks like this:

```
impriyansh.github.io/Half-a-Horse/#horse.left.PL8UJZNNTHXJV1HvFxft1l1bp3r5d7d9d9DJd4hBjB9aAGyo.yka
                                   |     |    |                                                |
                                   |     |    the lines                 a check, to notice cut-off links
                                   |     which half it is
                                   the animal
```

Browsers never send the part after the `#` to the website. The only way to see a drawing is to have its link.
Your browser also keeps a copy of what you drew, so you don't lose it when you close the page by accident. That copy
stays on your phone.

An Instagram message is said to hold 1,000 characters, so the text has to be short. The page throws away the points
that don't change the shape of a line, and writes the rest as small steps ("a bit right, a bit down") with two
characters each. Half a horse usually takes about 80 characters. If you draw a lot, it gets a little less exact until
it fits.

### The AI runs in the page

The AI is a small neural network, 178 KB in all. That's smaller than most photos. It runs on your phone in plain
JavaScript, with no libraries. You can read all of it in [`web/app/ai.js`](web/app/ai.js).

It looks at the drawing on a tiny grid of 40 by 40 pixels and compares it with 89 things it knows. 25 of them are the
animals you can be asked to draw. The other 64 are things like a toilet, a trombone and the Mona Lisa, because a
wrong answer should at least be a good one.

While your drawing appears again on the screen, the guesses you see are real. The AI looks nine times, and each time
it only knows the part that's been drawn so far.

### How it learned

It learned from 1.6 million doodles that people made for Google's game
[Quick, Draw!](https://quickdraw.withgoogle.com/). But those are whole animals by one person, and this game is about
halves by two people. So the training cuts doodles down the middle and joins the left half of one person's horse to
the right half of somebody else's. It also makes one half bigger, moves it up, tilts it or leaves a gap, because
that's what happens when you can't see what the other person did.

### How good is it?

This is how often it gets the animal right when the left half comes from one person and the right half from another.
It never learned from any of these doodles. There are 1,000 pairs for each animal.

| The two halves... | Its first guess is right | The animal is in its top three |
|---|---|---|
| line up well | 90% | 98% |
| line up badly | 86% | 96% |
| are a real mess | 66% | 84% |

Cutting up the doodles for the training makes a big difference. Another AI of the same size learned from whole doodles
only, for just as long. It gets 90% of whole doodles right, but only 70% of the halves that line up badly, and 42% of
the real messes.

The AI in the game also knows when it isn't sure. When it says it's 40 to 60% sure, it's right 50% of the time. When
it says 80% or more, it's right 96% of the time.

Butterflies are easy for it (95%). Giraffes are the hardest (76%), and what it says most often instead is "a horse".

These are all doodles that Google's game could recognise when they were whole. A really wild drawing can do worse, and
that's half the fun.

### What went wrong on the way

- **Half a dog looks like half of everything.** The first version knew 138 things, and it got fewer than half of the
  dogs, mice, frogs and lobsters right. So animals that look too much like others went out, and things that are funny
  when they're wrong, like a frying pan, came in.
- **Lines that started at the fold didn't show up.** People start drawing right at the edge of the paper, and a finger
  often lands a tiny bit past it. Those touches didn't count. The test that plays a whole game in a browser found this.
  Now a line can start anywhere around the paper, and the part that's on the paper is kept.
- **Straight legs turned into bananas.** The link only keeps a few points of every line, so the page draws smooth
  curves through them. At first that also bent the lines that should be straight. Now every curve looks at where the
  line came from and where it goes next, and sharp corners stay sharp.
- **Animals without eyes.** An eye is often just one tap, so it's a line that ends where it starts. Safari doesn't draw
  those, so on an iPhone the eyes would have been gone. Now a dot is a line that's a tiny bit longer than nothing.

## Running it on your computer

There's nothing to install or build. You just need something that serves the `web/` folder, for example:

```
npm start
```

or

```
python3 -m http.server --directory web
```

Then open the address it prints.

## Tests

```
npm test
```

These check that every drawing comes out of a link exactly as it went in, that cut-off or changed links are noticed,
and that the AI in the page gives the same answers as the one in Python. They need Node 22 or newer, and nothing else.

```
npm run check:ui
```

This plays the game in a real browser, like two friends would, on nine screen sizes. It also tries the things that
tend to go wrong, like apps that block copying, or a phone that closes the page before you're done. It takes about two
minutes and needs [Playwright](https://playwright.dev/):

```
npm install --no-save playwright
npx playwright install chromium
```

## Training the AI yourself

You don't need this to play or to change the page. It takes about 40 minutes on a computer with four cores, and it
doesn't need a graphics card.

```
cd train
pip install -r requirements.txt
python doodles.py    # downloads about 530 MB of doodles
python train.py      # teaches the AI and saves it in web/app/
python check.py      # shows how good it is, and saves the doodles for the tests
```

## What's where

| Where | What |
|---|---|
| `web/index.html` | the page |
| `web/app/app.js` | which screen you see and what the buttons do |
| `web/app/pad.js` | the paper you draw on |
| `web/app/ink.js` | tidying up lines |
| `web/app/link.js` | putting drawings into links and getting them out again |
| `web/app/memory.js` | what your browser remembers, so you don't lose a drawing |
| `web/app/pixels.js`, `ai.js` | what the AI sees, and the AI itself |
| `web/app/ai.bin`, `ai.json` | everything the AI learned |
| `web/app/animals.js`, `words.js` | the animals, and how the AI talks |
| `web/app/examples.js`, `strangers.js` | the drawings on the start page, and the strangers' halves |
| `web/app/reveal.js`, `save.js` | the big moment, and the picture you can save |
| `train/` | the Python that taught the AI |
| `test/`, `e2e/` | the tests |

## Where the data comes from

- **Doodles:** [The Quick, Draw! Dataset](https://github.com/googlecreativelab/quickdraw-dataset) by Google,
  shared under the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) licence. The AI learned from it. The
  examples on the start page, the strangers' halves, `test/doodles.json` and the pictures of the game all show doodles
  from it, cut in half.
- **Font:** [Bricolage Grotesque](https://github.com/ateliertriay/bricolage) by Mathieu Triay, under the
  [SIL Open Font License](web/app/font/LICENSE.txt).

The code is under the [MIT licence](LICENSE).
