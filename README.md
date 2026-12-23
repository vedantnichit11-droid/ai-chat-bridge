<p align="center"><img src="icons/icon-128.png" width="96" alt=""></p>

<h1 align="center">AI Chat Bridge</h1>

<p align="center">ChatGPT, Gemini and Claude can't see each other's chats.<br><b>This free browser extension fixes that.</b></p>

Ask ChatGPT `find my Gemini chat about the budget app` and it finds it. It works in every direction between ChatGPT, Gemini and Claude, and it can move PDFs, pictures and other files between them. Use only two of them? That's fine too.

<p align="center"><img src="docs/popup.png" width="300" alt="The extension's window, where you choose your Google account"></p>

> **Before you install:** this is unofficial and uses your own ChatGPT, Gemini and Claude logins. Using tools like this may be against their rules (Anthropic's terms, for example, don't allow scripts without permission), and your account could be limited, so use it at your own risk.

## Install

You need a computer with Chrome or Brave. It takes about 5 minutes.

**[⬇️ Download the ZIP](https://github.com/vedantnichit11-droid/ai-chat-bridge/archive/refs/heads/main.zip)**

<p align="center"><img src="docs/install.png" width="760" alt="1: unzip the download. 2: open the extensions page and turn on Developer mode. 3: click Load unpacked. 4: choose the folder that has fonts, icons, lib and sites inside."></p>

1. Unzip it and put the folder somewhere safe, like Documents. The extension stops working if you delete it.
2. Type `chrome://extensions` in the address bar (`brave://extensions` in Brave) and turn on **Developer mode**.
3. Click **Load unpacked**.
4. Choose the folder that has `fonts`, `icons`, `lib` and `sites` inside.

A setup page opens. Follow its 5 steps and you're done.

## Use

Just ask, and say the other app's name:

- In ChatGPT: `what was I working on in Gemini?`
- In ChatGPT: `get the biology PDF from my Gemini chat`
- In ChatGPT: `what was my earliest Gemini chat about?`
- In ChatGPT: `what did I do in Gemini yesterday?` or `find my portfolio chat from March, but not the React one`
- In Gemini: `what did I decide about the logo in ChatGPT?`
- In Claude: `find the budget app in ChatGPT and Gemini`

The AI replies with a code like `[[gemini: budget app]]`. That's normal. A small box then pops up in the corner with what it found. Click **Send**.

For files, tick the ones you want, click **Attach and fill in**, wait for the upload, then press Send.

**Tip:** keep one tab of each app open. It's faster, and no extra tabs pop up.

## If something goes wrong

| Problem | Fix |
|---|---|
| Nothing happens | Refresh the page and ask again |
| The AI says it can't see your other chats | Click the extension's icon, then **Setup guide and help**, and redo the step for that app. Then start a new chat. |
| It found the wrong chat | Click **Not the right chat?** in the box and type words that are really in that chat, or part of the file name |
| The AI ignores the extension, or looks in Google Drive | Wait a few seconds. If you named the other app, such as "from my ChatGPT chat", a box offers to search it. |
| Pictures or files are missing | Tick them in the box before you send. Pictures ChatGPT found on the web may have expired. Then open that chat and save them yourself. |
| A long text is cut off | A message has room for about 16,000 characters. If the box says **Too long for one message**, tick that chat to attach all of its text as a file. |
| It missed your earliest Gemini chat | Gemini only says when a chat was last used, and lists about 1,000 chats at most. Search for a word from that chat instead. |
| It finds nothing in Claude | If you have more than one Claude workspace, open the right one in Claude first. It searches the one you used last. |
| It searched the wrong Google account | Click **Search all my accounts** in the box, or click the extension's icon and pick another one |
| "Manifest file is missing" | You picked the outer folder. Pick the one inside it. |
| Google or Claude asks if you're human | Answer it there yourself, then stop searching for a few hours. If it keeps happening, stop searching that app. |

Still stuck? [Tell me here](../../issues) what happened.

## Privacy

There's no server, no tracking and no ads. Your chats aren't saved to your computer. Your settings and your Google account names and emails stay in your browser.

What you send does go to the other AI: ChatGPT is run by OpenAI, Gemini by Google and Claude by Anthropic.

## Update

Download the ZIP again, replace the old files, click **↻** on the extensions page, and refresh your ChatGPT, Gemini and Claude tabs.

Coming from 0.13 or older? Click the extension's icon, then **Setup guide and help**, and redo steps 2 to 4. The instructions for the AIs are new.

<details>
<summary><b>For developers</b></summary>

Plain JavaScript, no dependencies. Run the tests with `npm test` (Node.js 22.2+ and Chrome or Brave).

- `sites/`: everything that depends on the three websites. Look here first if something breaks.
- `lib/`: picks what to search for and which chats fit best.
- `background.js`: runs the searches.

It uses the same requests the websites make, with your own login. Login tokens only go to the site they belong to and are never saved. If Gemini's requests change, it reads the normal pages in a background tab instead.

Please don't raise the Gemini or Claude limits or add ways around their checks.

Thanks to [gemini-exporter](https://github.com/OTLFrostA/gemini-exporter), [ai-chat-exporter](https://github.com/nikolaylosev/ai-chat-exporter) and [parlai](https://github.com/kendreaditya/parlai) for working out Gemini's requests, and to ai-chat-exporter, parlai and [claude-graft](https://github.com/aaditya-v-more/claude-graft) for Claude's.

</details>

[MIT license](LICENSE). The fonts have [their own](fonts).
