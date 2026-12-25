<p align="center"><img src="icons/icon-128.png" width="96" alt=""></p>

<h1 align="center">Crosstalk</h1>

<p align="center">ChatGPT, Gemini and Claude can't see each other's chats.<br><b>Crosstalk gets them working together. It's a free browser extension.</b></p>

Ask ChatGPT `find my Gemini chat about the budget app` and it finds it. It works in every direction between ChatGPT, Gemini and Claude, and it can move PDFs, pictures and other files between them. Use only two of them? That's fine too.

<p align="center"><img src="docs/popup.png" width="300" alt="The extension's window, where you choose your Google account"></p>

> **Before you install:** this is unofficial and uses your own ChatGPT, Gemini and Claude logins. Using tools like this may be against their rules (Anthropic's terms, for example, don't allow scripts without permission), and your account could be limited, so use it at your own risk.

## Install

You need a computer with Chrome or Brave. It takes about 2 minutes.

**[⬇️ Download the ZIP](https://github.com/vedantnichit11-droid/crosstalk/archive/refs/heads/main.zip)**

<p align="center"><img src="docs/install.png" width="760" alt="1: unzip the download. 2: open the extensions page and turn on Developer mode. 3: click Load unpacked. 4: choose the folder that has fonts, icons, lib and sites inside."></p>

1. Unzip it and put the folder somewhere safe, like Documents. The extension stops working if you delete it.
2. Type `chrome://extensions` in the address bar (`brave://extensions` in Brave) and turn on **Developer mode**.
3. Click **Load unpacked**.
4. Choose the folder that has `fonts`, `icons`, `lib` and `sites` inside.

ChatGPT opens, and **Mr Octi**, a little purple octopus, says hello in the corner and shows you how to use him in four short steps. You can skip them, and there's nothing to set up. Just be logged in to the apps you want to use.

## Use

**Start your message with "Mr Octi"**, and he does it himself, before the AI even sees it:

- `Mr Octi, get my logo from Gemini`
- `Mr Octi, send this chat to Claude`
- `Mr Octi, make a bakery website. You do the HTML, Claude the CSS.`
- `Mr Octi, if you hit the limit, go on with Gemini`

He understands plain English and typos. If he isn't sure what you mean, he asks. If your message is only for the AI, it goes there as usual.

**Optional: without his name.** If you'd like the AI to ask Mr Octi by itself when you forget his name, set it up once: click the extension's icon, open **Extra: without his name** and choose **Set up**. It takes a minute for each app. Then you can just say the other app's name:

- In ChatGPT: `what was I working on in Gemini?`
- In ChatGPT: `get the biology PDF from my Gemini chat`
- In ChatGPT: `what was my earliest Gemini chat about?`
- In ChatGPT: `what did I do in Gemini yesterday?` or `find my portfolio chat from March, but not the React one`
- In Gemini: `what did I decide about the logo in ChatGPT?`
- In Claude: `find the budget app in ChatGPT and Gemini`

The AI replies with a code like `[[gemini: budget app]]`. That's normal. Mr Octi then tells you what it found. Click **Send**.

<p align="center"><img src="docs/octopus.png" width="600" alt="Mr Octi, the purple octopus, in all his moods: waiting, thinking, being petted, blowing bubbles, looking in ChatGPT with a green arm, in Gemini with a blue one, in Claude with an orange one, and more"></p>

**Mr Octi:** he grows an extra arm for each app he is looking in: green for ChatGPT, blue for Gemini and orange for Claude. His eyes follow your mouse, he likes to be petted, and when nothing happens he hums or blows bubbles now and then. In December he wears a Santa hat. Drag him to a corner or the middle of a side. He sticks there, and his speech bubble follows. Click him for three ready-made questions, such as "Latest update from Gemini", for the short guide (**Show me how**), and to check that everything works. You get other questions each time. They go into the message box, and you press Send. Not sure if everything works? Click him and choose **Is ChatGPT working?** While he is saying something, a click puts the bubble away, and another click brings it back. To hide him, click the extension's icon and open **Options**. You then get a plain box in the corner.

For files, tick the ones you want or click **Select all**, click **Attach and fill in**, wait for the upload, then press Send.

**Build something together:** say who does what, for example `Create a bakery website. You do the HTML, let Claude do the CSS and Gemini the JavaScript.` Each AI ends its part with a code like `[[next claude: the CSS]]`, and Mr Octi offers to hand the work to the next AI. You can change what it should do. Click **Hand over**: the next app opens with the task and the files filled in, and you press Enter. It ends at the last AI you name, and that one puts everything together. `ChatGPT -> Gemini -> Claude` works too. If the first AI should finish it, say so: `…then back to ChatGPT`. “You” is the AI you are typing to, so name the others. Nothing is ever sent by itself. To pass on a chat you already have, just say `hand the essay over to Gemini`. Your last messages and the files go along.

**Limit used up?** If an AI stops because your free messages are gone, Mr Octi says so and asks who should finish the work. Click **Continue in Gemini**, for example: the app opens with your request, the files and the last messages filled in, and a note about what is unfinished. You press Enter. You can also say it at the start: `Build a big shop website. If you hit the limit, hand over to Gemini.` He remembers which AIs are used up and only offers the ones that are left. If he does not notice it, click him, choose **Is Claude working?** and then **Let another AI finish this**.

**Tip:** keep one tab of each app open. It's faster, and no extra tabs pop up.

## If something goes wrong

| Problem | Fix |
|---|---|
| Nothing happens | Refresh the page and ask again |
| He found the wrong chat | Open Crosstalk, then **Options → Show log**. It says what he searched for and what was in each chat. Use a word from the chat's title or the file's name. |
| Mr Octi misunderstood you | Say it in a short sentence with the app's name, such as `Mr Octi, send this chat to Claude`. He understands English best. |
| The AI says it can't see your other chats | Start your message with `Mr Octi`. If it still doesn't work, click him, then **Is ChatGPT working?** (or Gemini, or Claude). He tells you what is wrong and helps you fix it. |
| It found the wrong chat | Click **Not the right chat?** in the bubble and type words that are really in that chat, or part of the file name |
| The AI ignores the extension, or looks in Google Drive | Wait a few seconds. If you named the other app, such as "from my ChatGPT chat", Mr Octi offers to search it. |
| Pictures or files are missing | Tick them in the bubble before you send. Pictures ChatGPT found on the web may have expired. Then open that chat and save them yourself. If you ask for a kind of file, such as a PDF, and the chat has none, Mr Octi also looks at the names in your ChatGPT library. |
| The AI wrote code in the chat, not as a file | Ask for it by kind, such as "get the CSS file from my Gemini chat". The extension turns the code into a file. |
| A long text is cut off | A message has room for about 16,000 characters, so only the parts that fit your question are sent. Say which part you need, such as "the last question of my ACM assignment chat". If the bubble says **Too long for one message**, tick that chat to attach all of its text as a file. |
| The next AI does not have all of the unfinished work | Only what the first app saved can be taken along, so the last lines may be missing. At most 10 files fit into one message. The names of the others are in the message, so you can ask for them. |
| It missed your earliest Gemini chat | Gemini only says when a chat was last used, and lists about 1,000 chats at most. Search for a word from that chat instead. |
| It finds nothing in Claude | If you have more than one Claude workspace, open the right one in Claude first. It searches the one you used last. |
| It searched the wrong Google account | Click **Search all my accounts** in the bubble, or click the extension's icon and pick another one |
| "Manifest file is missing" | You picked the outer folder. Pick the one inside it. |
| Google or Claude asks if you're human | Answer it there yourself, then stop searching for a few hours. If it keeps happening, stop searching that app. |

Still stuck? [Tell me here](../../issues) what happened.

## Privacy

There's no server, no tracking and no ads. Mr Octi understands you with a tiny language model (0.3 MB) that runs inside the extension, so your messages to him don't leave your computer until he does what you asked. Your chats aren't saved to your computer. Crosstalk keeps a log of your last 100 questions, with the names of the chats and files it found, so you can see why it picked them. Open it with **Options → Show log**, where you can also empty it or turn it off. The log, your settings, your Google account names and emails, and when a used up limit is over stay in your browser.

What you send does go to the other AI: ChatGPT is run by OpenAI, Gemini by Google and Claude by Anthropic.

## Update

Download the ZIP again and copy the new files into your **old folder**, over the old ones (from another folder, your settings start from zero). Then click **↻** on the extensions page, and refresh your ChatGPT, Gemini and Claude tabs.

If you set up an app and Mr Octi has learned something new, he asks to replace his old instructions there.

<details>
<summary><b>For developers</b></summary>

Plain JavaScript, no dependencies. Run the tests with `npm test` (Node.js 22.2+ and Chrome or Brave).

- `sites/`: everything that depends on the three websites. Look here first if something breaks.
- `sites/guide.js`: Mr Octi's welcome, the optional setup and the checks, with the text each AI gets.
- `sites/octi.js`: catches messages to Mr Octi and does what they say. `lib/understand.js` and `lib/brain.js` read them with the small model in `lib/model.bin`.
- `sites/team.js` and `lib/team.js`: hand work from one AI to the next.
- `lib/`: picks what to search for and which chats fit best.
- `lib/job.js`: one chat can have several jobs in it. It finds the messages and files that belong to the one that is handed over.
- `lib/trash.js`: trash management. It leaves out what does not belong to the question. `node tests/trash.test.js show` measures how well.
- `lib/log.js`, `log.html`: your own log.
- `background.js`: runs the searches.

It uses the same requests the websites make, with your own login. Login tokens only go to the site they belong to and are never saved. If Gemini's requests change, it reads the normal pages in a background tab instead.

Please don't raise the Gemini or Claude limits or add ways around their checks.

Thanks to [gemini-exporter](https://github.com/OTLFrostA/gemini-exporter), [ai-chat-exporter](https://github.com/nikolaylosev/ai-chat-exporter) and [parlai](https://github.com/kendreaditya/parlai) for working out Gemini's requests, and to ai-chat-exporter, parlai and [claude-graft](https://github.com/aaditya-v-more/claude-graft) for Claude's.

</details>

[MIT license](LICENSE). The fonts have [their own](fonts).
