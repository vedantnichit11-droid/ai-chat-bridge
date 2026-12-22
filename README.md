<p align="center"><img src="icons/icon-128.png" width="96" alt=""></p>

<h1 align="center">AI Chat Bridge</h1>

<p align="center"><b>Let ChatGPT and Gemini find things in each other's chats.</b><br>Free. No coding, no API keys, no paid plan.</p>

## What does it do?

Say you asked Gemini about something last month, but today you're using ChatGPT. Normally you'd have to open Gemini, dig for that chat, and copy it over.

With this extension, you just ask:

> **You, in ChatGPT:** find my Gemini chat about the budget app
>
> **ChatGPT:** *(looks through your Gemini chats and answers)*

It works the other way too: Gemini can look through your ChatGPT chats.

<p align="center"><img src="docs/popup.png" width="340" alt="The extension's small window, with a menu for choosing your Google account"></p>

## ⚠️ Read this first

- **It's unofficial.** OpenAI and Google did not make or approve it.
- **It uses the websites for you, through your own login.** This may be against their rules, so use it at your own risk.
- **Google may ask you to prove you're human** (a reCAPTCHA) if you search Gemini a lot. Solve it, then take a break for a few hours. If it keeps happening, stop using the Gemini search, because your account could be limited.
- **It's an early version.** It can stop working when ChatGPT or Gemini change their websites.

## Install it

You need a **computer** with **Brave** or **Chrome**. It doesn't work in the phone apps.

### Part 1: Add it to your browser

**[⬇️ Click here to download the ZIP](https://github.com/vedantnichit11-droid/ai-chat-bridge/archive/refs/heads/main.zip)**, then follow the picture:

<p align="center"><img src="docs/install.png" width="760" alt="1: unzip the download. 2: open the extensions page and turn on Developer mode. 3: click Load unpacked. 4: choose the folder that has fonts, icons, lib and sites inside."></p>

1. **Unzip it.** On Windows, right-click the ZIP and choose **Extract All**. On a Mac, double-click it. Then move the folder somewhere safe, like Documents. **Don't delete it later**, because the extension runs from that folder.
2. **Open the extensions page.** Copy this, paste it into the address bar at the top of your browser and press Enter:
   - Chrome: `chrome://extensions`
   - Brave: `brave://extensions`

   Then turn on **Developer mode** at the top right, and leave it on.
3. **Click Load unpacked** at the top left.
4. **Choose the folder** that has `fonts`, `icons`, `lib` and `sites` inside, then click **Select Folder**. Often there's an `ai-chat-bridge-main` folder inside another one with the same name. Open the first and choose the second. The window may look empty of files, because it only shows folders. That's normal.

Your browser may say the extension "may be unsafe". It says that about every extension that isn't from its store.

### Part 2: Follow the setup page

A **setup page opens by itself**. It has 4 steps with buttons, and types the ChatGPT message for you, so you just press Send.

Didn't open? Click the puzzle piece 🧩 at the top right of your browser, click **AI Chat Bridge**, then **Setup guide and help**. While you're there, click the pin so the icon stays visible.

## Use it

Ask in your own words, and mention the other app:

| Where | Try asking |
|---|---|
| ChatGPT | `find my Gemini chat about the budget app` |
| ChatGPT | `what was I working on recently in Gemini?` |
| Gemini | `what did I decide about the logo in ChatGPT?` |

You can ask for up to three things at once, like `get the C++ PDF from Gemini and the chat about the Call of Duty glitch`.

**What you'll see:**

1. The AI replies with a short code, like `[[gemini: budget app]]`. That's normal. You never have to type it yourself.
2. A small box appears in the bottom right corner while it searches.
3. The box shows what it found. Click **Send**, and the AI answers you.

### Move pictures and files

It works both ways. Say what kind of file you want, for example:

- In Gemini: `get the doomsday image from my ChatGPT chat`
- In ChatGPT: `get the biology PDF from my Gemini chat`

1. The box lists the files in that chat. Tick the ones you want and click **Attach and fill in**.
2. Check that they appear by the message box, wait for the upload, then press **Send** yourself. Files are never sent automatically.

If they don't appear, click **Save files** in the box and drag them from your Downloads into the chat.

Gemini takes up to 10 files per message, 100 MB each, and a ZIP can have at most 10 files inside. ChatGPT has its own upload limits, which are lower on the free plan. Old files may have been deleted, and those can't be moved.

## Common questions

**Do I need ChatGPT and Gemini open side by side?**
No. Only open the one you're asking in, and stay on that chat until the answer comes. If the other one isn't open, a tab may open in the background and close again by itself. Keep one tab of each open and no extra tab is needed.

**It found the chat, but nothing was sent. Why?**
Click **Send** in the small box in the corner. To skip this next time, tick **Always send without asking**. Try a few searches first, because this sends your chat text without showing you.

**I have more than one Google account.**
Click the extension's icon and choose which one to search. If one is missing, open Gemini once with that account, then open the extension again.

## Something not working?

| Problem | Try this |
|---|---|
| Nothing happens after the `[[gemini: ...]]` line | Refresh the page and wait 5 seconds. A **Search** button should appear. |
| ChatGPT says it can't access your Gemini chats | Do step 2 of the setup page again, then start a **new** chat. Check that memory is on in **Settings → Personalization → Memory**. If it still forgets, paste the text into **Custom instructions** in the same settings. |
| Gemini says it can't access your ChatGPT chats | Do step 3 of the setup page again, then start a **new** chat. |
| It says you're not logged in | Open that website in the same browser, log in, and try again. |
| It asks you to prove you're human | Open Gemini yourself, solve the check, and take a break for a few hours. |
| It didn't find the right chat | Use a few unusual words from that chat, like `gpt-oss-20b settings`. |
| "Manifest file is missing" when adding it | You chose the outer folder. Click **Load unpacked** again and choose the folder inside it. |
| The extension is turned off or gone | Check that **Developer mode** is on and that you didn't move or delete the folder. |
| It says the extension was updated | Refresh the page. |

**Still stuck?** Open the chat with the problem, click the extension's icon, then **Options → Check this page → Copy report**. Then open the [Issues page](../../issues), click **New issue**, say what happened and paste the report. The report contains no chat text.

## Is it private?

- **Nobody collects your data.** There's no server, tracking or ads. It only talks to ChatGPT's and Gemini's websites, and Google's file storage when you move a Gemini file.
- **Your chats are not saved to your computer.** If it has to open Gemini chats as pages, it keeps them in memory for up to 5 minutes, so follow-up questions are faster.
- **It saves a few things in your browser:** your settings, and your Google account names and emails so you can choose between them.
- **Files you move** pass through your browser's memory only. They're saved to your computer only if you click **Save files**.
- **The other AI does see what you send.** If ChatGPT searches your Gemini chats, the text you send goes to OpenAI. If Gemini searches ChatGPT, it goes to Google. Don't send anything you wouldn't want them to have.

## Good to know

- It can't search by date, like "chats from March".
- It reads only a few Gemini chats per question, so it can miss one that's buried deep.
- Each search uses one extra message from your ChatGPT or Gemini limit.

## Update or remove it

**Update:** download the ZIP again, replace the files in your old folder with the new ones, then click the ↻ button on the extension at `brave://extensions` or `chrome://extensions`. Refresh your ChatGPT and Gemini tabs.

**Remove:** click **Remove** on that same page and delete the folder. Then tell ChatGPT to forget the browser extension instruction, and delete the one you added in Gemini's settings.

---

<details>
<summary><b>For developers</b></summary>

Plain JavaScript with no dependencies. The tests need Node.js 22.2 or newer, and Brave or Chrome. Set `CHROME` to the browser's path if it isn't found.

```
npm test
```

| Folder | What it does |
|---|---|
| `sites/` | Everything that depends on how each website is built. Look here first after a redesign. |
| `lib/` | Decides what to search for, which chats to open and how to rank them |
| `background.js` | Runs the searches |
| `tests/` | Uses made-up pages, so passing tests don't prove the real sites still work |

To search ChatGPT, it makes the same requests as ChatGPT's own search box, using your existing login. The login token is only sent to chatgpt.com and is never saved. Gemini works the same way (`sites/gemini-api.js`), and its page token is only sent to gemini.google.com. If Google changes those requests, the extension reads Gemini's normal pages in a background tab instead (`sites/gemini.js`).

How Gemini's requests work was learned from [gemini-exporter](https://github.com/OTLFrostA/gemini-exporter), [ai-chat-exporter](https://github.com/nikolaylosev/ai-chat-exporter) and [parlai](https://github.com/kendreaditya/parlai).

Please don't raise the Gemini limits in `lib/sources.js` or add ways around Google's checks.

</details>

## License

[MIT](LICENSE): free to use, change and share. The fonts have their own licenses in [`fonts/`](fonts).
