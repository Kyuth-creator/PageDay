# PageADay

PageADay is a local reading app. Uploaded books and reading progress are stored on this computer.

Each browser gets its own library and progress. Settings shows its library code; enter that code in another browser to share the library or to get it back after clearing cookies.

## Setup

Install Python, Node.js, and npm. From the project root:

```sh
python3 -m venv server/.venv
server/.venv/bin/python -m pip install -r server/requirements.txt
npm install
npm --prefix web install
cp -n server/.env.example server/.env
```

Open `server/.env` and add your Gemini API key:

```env
GEMINI_API_KEY=your_api_key_here
```

Keep `server/.env` private; it is excluded from Git.

## Run the servers

Run these in separate terminals from the project root:

```sh
npm run dev:server
```

```sh
npm --prefix web run dev
```

The combined development command is also available as `npm run dev`. Stop the servers with Ctrl+C.
