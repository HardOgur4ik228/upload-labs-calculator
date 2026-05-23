# Upload Labs Planner

Upload Labs Planner is a static GitHub Pages app for visualizing Upload Labs schematics as an interactive node graph. It uses React and React Flow from CDN, renders a full-screen dark UI, and supports animated connections, draggable nodes, zoom, pan, minimap, and auto-fit graph rendering.

## Project structure

```text
upload-labs-planner/
├── index.html
├── style.css
├── app.js
└── README.md
```

## Features

- Schematic visualizer for Upload Labs format
- Parser for `windows=[]`, `connectors={}`, and `outputs_id=[]`
- Graph generation into nodes and animated edges
- Full-screen React Flow canvas
- Dark Upload Labs-inspired interface
- Draggable nodes with zoom, pan, minimap, and `fitView`
- Pure static deployment, suitable for GitHub Pages

## Run locally

Because the app is a static site, you can open `index.html` directly in the browser or serve the folder with any static server.

### Option 1: open directly

Open `index.html` in a browser.

### Option 2: simple local server

If Python is installed:

```bash
python -m http.server 8080
```

Then open `http://localhost:8080`.

## How to upload to GitHub

1. Create a new repository named `upload-labs-planner`.
2. Upload these files to the repository root:
   - `index.html`
   - `style.css`
   - `app.js`
   - `README.md`
3. Commit the files to the `main` branch.

## How to enable GitHub Pages

1. Open the repository on GitHub.
2. Go to `Settings -> Pages`.
3. In `Build and deployment`, choose `Deploy from branch`.
4. Select branch `main`.
5. Select folder `/ (root)`.
6. Click `Save`.

After GitHub finishes deployment, the site will be available through GitHub Pages.
