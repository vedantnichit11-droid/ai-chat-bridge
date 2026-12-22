<p align="center"><img src="icons/icon-128.png" width="96" alt=""></p>

# AI Chat Bridge

A free browser extension that lets **ChatGPT search your Gemini chats** and **Gemini search your ChatGPT chats**.

Ask normally, for example *"get the settings from my Gemini chat about gpt-oss-20b"*. The assistant asks the extension to search, and answers using what it finds. No API keys, no paid plan, no server.

<p align="center"><img src="docs/popup.png" width="340" alt="The extension's popup, with a menu for choosing the Gemini account"></p>

> **Early version.** It has been tested mostly on one person's setup, in Brave on Windows. It depends on how both websites are built, so a redesign can break it.

## Before you install

- This is an unofficial project. It is not made, approved or supported by OpenAI or Google.
- It automates both websites through your own login. That may go against their terms, so check them and decide for yourself.
- **Google may show you a reCAPTCHA** if you search Gemini a lot. Solve it yourself and take a break for a few hours. If it keeps happening, stop using the Gemini search, because your account could be limited.

## Install

Works in Brave, and should work in Chrome, Edge and other Chromium browsers.

1. Click **Code → Download ZIP** on this page and unzip it. Keep the folder, because the browser runs the extension from there.
2. Open `brave://extensions` (or `chrome://extensions`) and turn on **Developer mode**.
3. Click **Load unpacked** and choose the unzipped folder that contains `manifest.json`.
4. Log in to [chatgpt.com](https://chatgpt.com) and [gemini.google.com](https://gemini.google.com) in the same browser.
5. Click the extension's icon, open **Setup and help**, and copy each text into the matching app:
   - **ChatGPT:** Settings → Personalization → Custom instructions
   - **Gemini:** Settings → Instructions for Gemini
6. Refresh any ChatGPT and Gemini tabs that were already open.

## Use

| Ask in | Example |
|---|---|
| ChatGPT | `find my Gemini chat about the budget app` |
| ChatGPT | `what was I working on recently in Gemini?` |
| Gemini | `what did I decide about the logo in ChatGPT?` |

A panel shows the results before anything is sent. Tick **Always send without asking** if you want it to be automatic.

If you use several Google accounts, choose which one to search from the extension's icon.

## Privacy

- There is no server, tracking or analytics. The extension only talks to chatgpt.com and gemini.google.com.
- Your chats are never written to disk by the extension. Gemini chats it has just read are kept in memory for up to 5 minutes, so follow-up questions are faster.
- Only two settings are saved: the chosen account and whether to send without asking.
- When you send results, that chat text goes to the other company. Searching Gemini from ChatGPT shares the matching Gemini text with OpenAI, and the other way round with Google.
- To search ChatGPT, it makes the same requests ChatGPT's own search box makes, using your existing login. Your login is only sent to chatgpt.com and is never saved.

## Limits

- It cannot filter by date.
- Each question opens only a few Gemini chats, to avoid overloading the site. A deeply buried chat can be missed, so use distinctive words.
- It works in desktop browsers, not in the phone apps.

## If something breaks

Open the chat that has the problem, click the extension's icon, then **Setup and help → Check this page**. When you open an issue, include the text from **Copy report**. It describes the page layout and contains no chat text.

## Development

Plain JavaScript with no dependencies. The tests need Node.js 22.2 or newer, and Brave or Chrome (set `CHROME` to the browser's path if it is not found).

```
npm test
```

| Folder | What it does |
|---|---|
| `sites/` | Everything that depends on how each website is built. Fix this first after a redesign. |
| `lib/` | Decides what to search for, which chats to open and how to rank them |
| `background.js` | Runs the searches |
| `tests/` | Uses made-up pages, so passing tests do not prove the real sites still work |

Please do not raise the Gemini limits in `lib/sources.js` or add ways around Google's checks.

## License

[MIT](LICENSE). The fonts have their own licenses in [`fonts/`](fonts).
