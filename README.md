# push_swap explainer

A small local website that explains the whole push_swap project, with interactive demos.

## Run

The server shows the C code of the push_swap project, so put both folders side by side:

```
git clone https://github.com/ayminem/push_swap.git
git clone https://github.com/ayminem/push_swap-explainer.git
cd push_swap-explainer
node server.js
```

Then open http://localhost:4242. You only need Node (no `npm install`, no dependencies).

- `PORT=8080 node server.js` uses another port.
- `PROJECT=C:/path/to/push_swap node server.js` reads the C code from another folder. By default the server reads `../push_swap`.

## What is inside

- `server.js`: the Node server. It serves `public/` and gives the page read-only access to the project's `.c`, `.h`, `.md` files and `Makefile` (never anything outside the project folder, `.git` or `obj`). It only listens on `127.0.0.1`.
- `public/pushswap.js`: a JavaScript copy of push_swap (parsing, ranks, disorder, the 11 moves, the three sorts, adaptive, `--bench` text, the checker). It prints exactly the same moves as the C program: 296 runs on 1 to 500 numbers, all strategies, gave identical output.
- `public/index.html`, `app.js`, `style.css`: the explainer pages, the step-by-step demos, the visualizer and the source browser.
