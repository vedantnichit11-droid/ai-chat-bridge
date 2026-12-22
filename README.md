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

### Step 1: Download it

1. At the top of this page, click the green **Code** button, then **Download ZIP**.
2. Find the ZIP in your Downloads. On Windows, right-click it and choose **Extract All**. On a Mac, double-click it.
3. Move the new folder somewhere safe, like Documents. **Don't delete it later**, because the extension runs from that folder.

### Step 2: Add it to your browser

1. Type this in the address bar and press Enter:
   - Brave: `brave://extensions`
   - Chrome: `chrome://extensions`
2. Turn on **Developer mode** (the switch at the top right).
3. Click **Load unpacked**.
4. Choose the folder you extracted. If you get an error about a missing manifest, open that folder and choose the one inside it that contains `manifest.json`.

You should now see **AI Chat Bridge** in the list. 🎉

**Tip:** click the puzzle piece 🧩 near the address bar and pin the extension, so its icon is always visible.

### Step 3: Log in

Log in to both [chatgpt.com](https://chatgpt.com) and [gemini.google.com](https://gemini.google.com) in that same browser.

### Step 4: Tell ChatGPT and Gemini about it

They need a short instruction so they know they can search. You only do this once for each.

1. Click the extension's icon and open **Setup and help**.
2. Click **Copy for ChatGPT**. Open a new ChatGPT chat (not a temporary one), paste it and send it. ChatGPT should say it saved it.
3. Click **Copy for Gemini**. In Gemini, open **Settings → Personal context** (some people see **Personal Intelligence** instead). Under **Instructions for Gemini**, click **+ Add**, paste it and save. Can't find it? Paste it as the first message of a Gemini chat instead. It then works in that chat.
4. Refresh any ChatGPT and Gemini tabs you already had open.

That's it!

## Use it

Start a new chat and ask in your own words:

| Where | Try asking |
|---|---|
| ChatGPT | `find my Gemini chat about the budget app` |
| ChatGPT | `what was I working on recently in Gemini?` |
| Gemini | `what did I decide about the logo in ChatGPT?` |

**What you'll see:**

1. The AI replies with a short code, like `[[gemini: budget app]]`. That's normal. It's how it asks the extension to search.
2. A small box appears in the corner while it searches.
3. The box shows what it found. Click **Send**, and the AI answers you.

**Want it to be automatic?** Tick **Always send without asking**. Try a few searches first, because this sends your chat text without showing you.

**More than one Google account?** Click the extension's icon and choose which one to search.

## Something not working?

| Problem | Try this |
|---|---|
| Nothing happens after the `[[gemini: ...]]` line | Refresh the page and wait 5 seconds. A **Search** button should appear. |
| ChatGPT says it can't access your Gemini chats | Ask it `what do you remember about my browser extension?` If it doesn't know, check that memory is on in **Settings → Personalization → Memory**, then do Step 4 again. If it still forgets, paste the text into **Custom instructions** in the same settings. |
| Gemini says it can't access your ChatGPT chats | Check that you saved the instruction from Step 4, then start a **new** chat. |
| It says you're not logged in | Open that website in the same browser, log in, and try again. |
| It asks you to prove you're human | Open Gemini yourself, solve the check, and take a break for a few hours. |
| It didn't find the right chat | Use a few unusual words from that chat, like `gpt-oss-20b settings`. |
| Your Google account isn't in the list | Open Gemini once with that account, then open the extension again. |
| It says the extension was updated | Refresh the page. |

**Still stuck?** Open the chat with the problem, click the extension's icon, then **Setup and help → Check this page → Copy report**. Then open the [Issues page](../../issues), click **New issue**, say what happened and paste the report. The report contains no chat text.

## Is it private?

- **Nobody collects your data.** There's no server, tracking or ads. It only talks to ChatGPT's and Gemini's websites.
- **Your chats are not saved to your computer.** Gemini chats it just read stay in memory for up to 5 minutes, so follow-up questions are faster.
- **It saves a few things in your browser:** your settings, and your Google account names and emails so you can choose between them.
- **The other AI does see what you send.** If ChatGPT searches your Gemini chats, the text you send goes to OpenAI. If Gemini searches ChatGPT, it goes to Google. Don't send anything you wouldn't want them to have.

## Good to know

- It can't search by date, like "chats from March".
- It opens only a few Gemini chats per question, so it can miss one that's buried deep.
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

To search ChatGPT, it makes the same requests as ChatGPT's own search box, using your existing login. The login token is only sent to chatgpt.com and is never saved. Gemini is searched through its normal pages in a background tab.

Please don't raise the Gemini limits in `lib/sources.js` or add ways around Google's checks.

</details>

## License

[MIT](LICENSE): free to use, change and share. The fonts have their own licenses in [`fonts/`](fonts).
