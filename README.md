# Solvane

A demo website for a fictional AI cloud, with a free AI chat that runs in the visitor's browser.

## Run it

The chat uses a web worker, so serve the folder instead of opening the file directly:

    python3 -m http.server 8000

Then open http://localhost:8000. There is no build step, and any static host works.

## How the free AI works

`ai-worker.js` loads Transformers.js from a CDN and downloads the open model
`HuggingFaceTB/SmolLM2-360M-Instruct` from Hugging Face. Replies are generated on the
visitor's device, with WebGPU when available. Change `MODEL` to try another model that
has ONNX weights.

## Before real use

Company name, prices, products and API addresses are samples, and the contact form
does not send anything.
