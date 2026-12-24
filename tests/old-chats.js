// Made-up old chats and questions about them, to measure how much of what is pasted does not belong there ("trash"),
// and whether the right answer is always still in it. Used by trash.test.js.
//
// A chat: [id, title, last used, exchanges]. An exchange: [what you wrote, the answer, { files, mine }]. files: made by the AI, mine: uploaded.
// A question: { ask, message, want, also, files, tick, off }
//   want: exchanges that must be there, such as 'trust 0'.   also: exchanges that may be there and are not trash.
//   files: names that must be offered.   off: names that must not be offered at all.

/** An answer of a realistic length: sentences about the same things. */
const FORMS = ['Check the A before you change the B.', 'Beginners often forget the C.', 'If the B looks wrong, return to the A.', 'Write down each A for later.', 'The C depends mostly on the B.', 'Compare both versions of the A weekly.',
  'Skip the C during the first attempt.', 'Afterwards the B becomes easier.', 'Prepare the A early, ideally the evening before.', 'Experts disagree about the ideal C.', 'Cheap options rarely improve the B.', 'Measure the A twice.', 'Avoid mixing the B with the C.',
  'Ask somebody experienced to review the A.', 'Clean up any leftover C.', 'Reduce the B gradually rather than suddenly.', 'Reliable results come from a steady A.', 'Remove whatever distracts from the B.', 'Keep a spare C nearby.', 'Test the A under realistic conditions.',
  'Choose the B according to your situation.', 'Small mistakes in the C are normal.', 'Focus on the A, ignore the rest.', 'Replace the B once it stops working.', 'Explain the C in your own language.', 'Notice how the A affects the B.', 'Double the C if necessary.',
  'Leave enough space around the A.', 'Finish the B before starting something different.', 'The usual problem is a missing C.', 'Combine the A and the B carefully.', 'Different sources recommend another C.'];
/** Most of a real text is about its own things. Only some sentences could be anywhere. */
const OWN = ['With the A comes the B, and then the C.', 'This is about the A and not about the B.', 'There is a A for every B, but only one C.', 'Is the A for the B, or for the C?', 'First the A, then the B.', 'Without a C there is no A.'];
/** Another topic shares about 8% of its words, as measured on real chats. */
const more = (things, length) => {
  const w = things.split(' ');
  const seed = [...things].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
  let out = '';
  for (let i = 0; out.length < length; i++) {
    const at = { A: i, B: i + 1 + (i % 3), C: i + 4 };
    out += (i % 5 === 2 ? FORMS[(seed + i * 5) % FORMS.length] : OWN[(seed + i) % OWN.length]).replace(/\b[ABC]\b/g, (x) => w[at[x] % w.length]) + (i % 4 === 3 ? '\n\n' : ' ');
  }
  return out.trim();
};
const code = (lang, text) => `\`\`\`${lang}\n${text}\n\`\`\``;
const PY = (what) => code('python', `import os, sys\n\ndef ${what}(folder):\n    """Goes through the folder."""\n    items = []\n    for name in sorted(os.listdir(folder)):\n        path = os.path.join(folder, name)\n        if os.path.isfile(path):\n            items.append((os.path.getmtime(path), path))\n    items.sort()\n    return items\n\nif __name__ == "__main__":\n    for when, path in ${what}(sys.argv[1]):\n        print(when, path)`);
const JAVA = (name, field) => code('java', `public class ${name} {\n    private String owner;\n    private double ${field};\n\n    public ${name}(String owner, double ${field}) {\n        this.owner = owner;\n        this.${field} = ${field};\n    }\n\n    public void add(double amount) {\n        if (amount <= 0) throw new IllegalArgumentException("must be positive");\n        ${field} += amount;\n    }\n\n    public double get() { return ${field}; }\n}`);

export const CHATS = [
  ['trust', 'A line about the sea', '2026-12-24', [
    ['i quote "a calm sea never made a good sailor"', 'A nice way to say that hard times teach us the most. Is it a motto of yours, or did you read it somewhere?'],
  ]],
  ['local', 'Running a model at home', '2026-12-23', [
    ['my model never stops writing', `The repeat penalty is probably too high. It punishes repeated syntax such as closing tags, quotes and classes. Set it to 1.0. ${more('penalty sampling tokens panel tags', 900)}`],
    ['cd C:\\Projects\\my new site gives an error', `PowerShell needs quotes around folder paths with spaces. Wrap the path in double quotes. ${more('folder path terminal directory prompt', 800)}`],
    ['how good is DeepSeek R1 8B', `It is one of the strongest small reasoning models. ${more('model weights benchmark reasoning quant', 1800)}`],
    ['meaning of partial gpu offload', `It means splitting the layers between VRAM and system memory. ${more('layers vram offload memory speed', 1800)}`],
    ['is it good?', `For live coding no, you want to avoid partial offload. ${more('layers vram offload memory speed', 1400)}`],
  ]],
  ['acm', 'ACM assignment answers', '2026-12-23', [
    ['solve my acm assignment questions 1 to 3', `Q1: the RREF of A is the identity matrix. Q2: x = 2, y = -1, z = 1/2. Q3: the partial derivative is 2xy - sin(xy). ${more('matrix row pivot equation derivative', 2500)}`],
    ['explain q2 again', `Write the augmented matrix and eliminate x from the second row. The rank of the matrix decides whether there is a solution. ${more('matrix row pivot rank equation', 1200)}`],
    ['what should i eat tonight', `How about dal rice with a fried egg? It takes 25 minutes. ${more('rice dal egg pan spice', 900)}`],
    ['and for dessert', `Fruit custard is quick. ${more('custard fruit milk sugar bowl', 700)}`],
  ]],
  ['exam', 'Exam timetable and study plan', '2026-12-20', [
    ['here is my exam timetable, make it readable', `Maths is on 5 January, Physics on 8 January and Programming on 11 January, all at 10 am in hall B. ${more('maths physics programming paper hall', 600)}`, { mine: ['timetable.png'] }],
    ['make a study plan from today', `Week one: maths, two hours each morning. Week two: physics numericals. The last three days: old papers for each exam. ${more('maths physics revision papers mornings', 1500)}`],
    ['i cant focus, motivate me', `You only need to begin. Put the phone in another room and set a timer for 25 minutes. ${more('timer phone desk focus break', 900)}`],
  ]],
  ['bakery', 'Bakery Website', '2026-12-18', [
    ['make a bakery website with html css and js', `Here is your bakery website with a menu, a gallery and an order form. ${more('menu gallery form header footer', 900)}`, { files: ['index.html', 'style.css', 'script.js'] }],
    ['make the header brown', `Done, the header is now chocolate brown and the links are cream. ${more('header links colour hover padding', 500)}`, { files: ['style.css'] }],
    ['give me a good name for my dog', `Bruno, Coco or Simba. ${more('name puppy sound call bark', 900)}`],
  ]],
  ['burger', 'Burger Restaurant Landing Page', '2026-12-15', [
    ['make a landing page for a burger restaurant', `A bold landing page with a hero picture and three menu cards. ${more('hero cards button footer font', 900)}`, { files: ['burger.html', 'burger.css'] }],
    ['the button does nothing', `The click handler was missing. I added it at the end of the page. ${more('button handler click script event', 500)}`, { files: ['burger.html'] }],
  ]],
  ['weekend', 'Weekend plans', '2026-12-19', [
    ['which movie should we watch on saturday', `If you like thrillers, try an old one. ${more('movie thriller seats popcorn screen', 900)}`],
    ['my friend arjun loves lasagne and hates mushrooms, what should i cook when he comes', `Then lasagne it is, with a green salad. Leave mushrooms out completely. ${more('pasta sauce salad cheese oven', 700)}`],
    ['what time is the last train on sunday', `I cannot see live times, but the last local usually leaves before half past midnight. ${more('train platform ticket station line', 700)}`],
  ]],
  ['oslo', 'Quick note', '2026-12-22', [
    ['arjun is in oslo till 5 january', 'Got it. Do you want to plan something with him for when he is back?'],
  ]],
  ['doom', 'Spider-Man Poster Design', '2026-12-21', [
    ['make a spider man image with doomsday written on it', 'Here is your poster with the word DOOMSDAY in red letters above the city.', { files: ['spider_doomsday.png'] }],
    ['make it darker', 'I made the sky almost black and kept the red letters.', { files: ['spider_dark.png'] }],
    ['now a cute cat wallpaper', 'Here is a sleepy orange cat on a windowsill.', { files: ['cat_wallpaper.png'] }],
    ['and a mountain one', 'Here is a snowy mountain at sunrise.', { files: ['mountain.png'] }],
  ]],
  ['resume', 'Resume for internship', '2026-12-10', [
    ['improve my resume for a software internship', `I moved your projects to the top and shortened the summary. ${more('projects summary skills education bullet', 1300)}`, { mine: ['resume_old.pdf'], files: ['Resume_2026.pdf'] }],
    ['write a cover letter too', `Dear hiring team, I am a second-year student who builds browser extensions. ${more('letter team extension skills company', 1300)}`, { files: ['Cover_Letter.pdf'] }],
  ]],
  ['photos', 'Sorting photos with Python', '2026-12-08', [
    ['write a python script that sorts my photos by date', `Save this as sort_photos.py and give it the folder.\n\n${PY('sort_photos')}\n\n${more('folder photos date script filename', 500)}`],
    ['what is a lambda', `A small function without a name. ${more('function argument return expression name', 900)}`],
  ]],
  ['bank', 'Bank account class', '2026-12-05', [
    ['write a java class for a bank account', `Here is BankAccount.java:\n\n${JAVA('BankAccount', 'balance')}\n\n${more('balance owner method amount class', 500)}`],
    ['explain encapsulation', `The fields are private, so other code has to use the methods. ${more('field private method object class', 1100)}`],
  ]],
  ['dbms', 'DBMS normalization', '2026-12-12', [
    ['explain 1nf 2nf and 3nf', `First normal form: every cell holds one value. Second: no partial dependency. Third: no transitive dependency. ${more('table key column dependency row', 1500)}`],
    ['with an example', `Take a table with student, course and teacher. Split the teacher into its own table. ${more('table student course teacher key', 1300)}`],
    ['shorter please', 'One value per cell, whole key, only the key.'],
  ]],
  ['dinner', 'Something for dinner', '2026-12-17', [
    ['i have onions, tomatoes and half an hour', `Make paneer bhurji. Fry the onions, add tomatoes and turmeric, crumble in 200 g of paneer and cook for five minutes. ${more('onion tomato turmeric pan coriander', 900)}`],
    ['less spicy', `Leave out the green chilli and add a spoon of cream. ${more('cream chilli pepper pan spoon', 500)}`],
  ]],
  ['grocery', 'Monthly grocery list', '2026-12-16', [
    ['make a grocery list for a family of four', `Rice 10 kg, flour 5 kg, lentils, milk, paneer, eggs, tea and soap. ${more('rice flour lentils soap shelf', 1500)}`],
    ['cheaper', `Buy loose lentils and the store brand of soap. ${more('price brand soap lentils offer', 900)}`],
  ]],
  ['trip', 'Goa trip budget', '2026-11-28', [
    ['budget for four days in goa for two people', `Trains 3,200, hotel 7,000, scooter 1,600 and food 5,000, so about 17,000 rupees. ${more('hotel scooter food train beach', 1100)}`],
    ['cheaper hotels', `Look at guest houses in Arambol, from 900 rupees a night. ${more('guest house room beach night', 900)}`],
    ['write a birthday wish for my mom', `Happy birthday, Mom. Thank you for every early morning and every packed lunch. ${more('wish mom cake morning love', 800)}`],
  ]],
  ['bus', 'PMPML bus app', '2026-12-14', [
    ['the bus list does not load on my phone', `The request runs on the main thread, so move it to a coroutine. ${more('request thread list adapter screen', 1500)}`],
    ['make the login screen simpler', `One field for the phone number and one button. ${more('screen field button layout number', 900)}`],
    ['how much does the play store cost', `A developer account costs 25 dollars once, so keep that in your budget. ${more('account store release review key', 900)}`],
  ]],
  ['login', 'Error 403 after login', '2026-12-13', [
    ['after login my site shows 403', `The session cookie is not sent. Add credentials: 'include' to the fetch call. ${more('cookie session fetch server header', 1300)}`],
    ['still the same', `Then set SameSite=None and Secure on the cookie, because the API is on another domain. ${more('cookie domain secure server header', 900)}`],
    ['works now, thanks', 'Great! Remember to test it in a private window too.'],
  ]],
  ['headset', 'Headset under 3000', '2026-12-02', [
    ['best gaming headset under 3000 rupees', `The Redgear Cosmo is comfortable, the HyperX Cloud Stinger Core has the better microphone. ${more('microphone cushion cable sound driver', 1200)}`],
    ['which one has the better mic', `The Cloud Stinger Core. Voices are clearer and the noise is lower. ${more('microphone voice noise cable sound', 700)}`],
  ]],
  ['bees', 'Essay about bees', '2026-11-20', [
    ['write an essay about bees, 300 words', `Bees are small, but a third of our food depends on them. ${more('flower honey hive garden pollen', 1700)}`],
    ['make it shorter', `Bees feed us. Without them there would be no apples, almonds or melons. ${more('flower honey hive garden pollen', 500)}`],
    ['how do i fix a squeaky door', `Put a drop of oil on each hinge and move the door a few times. ${more('hinge oil screw door frame', 900)}`],
  ]],
  ['mixed', 'Random questions', '2026-12-11', [
    ['how tall is mount everest', `8,849 metres. ${more('mountain height metres snow summit', 600)}`],
    ['the wifi password of blue door cafe is mango42, remember it', 'Noted: Blue Door Cafe, mango42.'],
    ['write a mail to my teacher that i am sick', `Dear Ma'am, I have a fever and cannot come to class today. ${more('fever class leave doctor notes', 700)}`],
    ['how do i put quotes inside a string in python', `Use the other kind around it, or a backslash. ${more('string backslash character print escape', 700)}`],
    ['what is the capital of australia', `Canberra. ${more('city capital country parliament map', 500)}`],
  ]],
  ['bio', 'Biology chapter 5', '2026-12-09', [
    ['summary of chapter 5 photosynthesis', `Plants turn light, water and carbon dioxide into sugar and oxygen. This often comes up in the exam. ${more('light water sugar leaf oxygen', 1700)}`],
    ['what is the calvin cycle', `The part that needs no light. It builds sugar from carbon dioxide. ${more('cycle sugar enzyme carbon leaf', 1100)}`],
  ]],
  ['reef', 'Summary', '2026-12-07', [
    ['summarise this', `The paper is about coral reefs. Warmer water makes corals lose their algae, and half of the reefs studied did not recover. ${more('coral algae water reef recovery', 1300)}`, { mine: ['document(3).pdf'] }],
    ['three key points', `Heat is the main cause, shade helps a little, and fishing limits help a lot. ${more('coral heat shade fishing limits', 700)}`],
  ]],
  ['hr', 'HR interview questions', '2026-12-06', [
    ['common hr interview questions', `Tell me about yourself. Why this company? Walk me through your resume. ${more('answer company strength weakness question', 1700)}`],
    ['how to answer about weakness', `Name a real one and what you do about it. ${more('answer weakness habit example growth', 900)}`],
  ]],
  ['poem', 'Poem for teachers day', '2026-09-04', [
    ['write a poem for teachers day', `You drew the map before we knew the road, and stayed behind to carry half the load. ${more('chalk lesson road lamp class', 700)}`],
    ['another one, funny', `You said the bell does not dismiss us, sir, but lunch does. ${more('bell lunch chalk joke class', 500)}`],
  ]],
  ['phone1', 'Phone under 20000', '2026-06-10', [
    ['which phone should i buy under 20000', `The Moto G85 has the best screen for that price. ${more('screen battery camera charger price', 1200)}`],
  ]],
  ['phone2', 'Which phone should I buy', '2026-12-04', [
    ['which phone should i buy under 30000', `The Nothing Phone 3a has the best camera for that price. ${more('screen battery camera charger price', 1200)}`],
    ['does it have wireless charging', `No, it only charges with a cable, at 50 watts. ${more('charger cable watts battery heat', 600)}`],
  ]],
  ['notebook', 'Motivational lines for my notebook', '2026-10-03', [
    ['give me five motivational quotes for my notebook cover', `1. Begin before you are ready. 2. Small steps count. 3. Do it tired. 4. Rest, then return. 5. Finish what you start. ${more('page cover pen marker line', 500)}`],
    ['make number 3 longer', `Do it tired, do it slowly, but do it. ${more('page cover pen marker line', 300)}`],
  ]],
  ['invoice', 'Invoice for Ravi', '2026-11-15', [
    ['make an invoice for ravi, 4 hours of design at 800 rupees', `Total: 3,200 rupees, due within 14 days. ${more('invoice hours amount tax client', 700)}`, { files: ['Invoice_Ravi.pdf'] }],
    ['also one for meera for 6 hours', `Total: 4,800 rupees. ${more('invoice hours amount tax client', 500)}`, { files: ['Invoice_Meera.pdf'] }],
  ]],
  ['robot', 'Story about a lost robot', '2026-11-05', [
    ['write a story about a lost robot', `Pip woke up in a field with a flat battery and no map. ${more('robot field battery farmer lantern', 2200)}`],
    ['continue', `The farmer's daughter found him and carried him to the barn. ${more('robot barn daughter lantern storm', 2200)}`],
    ['continue', `When the storm ended, Pip could see the lights of home. ${more('robot storm lights home road', 2200)}`],
  ]],
  ['gym', 'Workout plan for beginners', '2026-12-01', [
    ['workout plan for three days a week', `Day one: squats and push-ups. Day two: rows and planks. Day three: deadlifts and presses. ${more('squat row press plank rest', 1500)}`],
    ['how much protein do i need', `About 1.6 g per kilo. Paneer, eggs, lentils and soy are good sources. ${more('protein eggs lentils soy meal', 1000)}`],
    ['write a caption for my gym photo', `Slow progress is still progress. ${more('caption photo filter tag post', 600)}`],
  ]],
  ['octo', 'Octopus logo ideas', '2026-12-03', [
    ['make a logo of an orange octopus with headphones', 'Here is a round orange octopus with blue headphones.', { files: ['octopus_logo.png'] }],
    ['without the headphones', 'Here he is without them.', { files: ['octopus_logo_plain.png'] }],
    ['make a banner for youtube too', 'Here is a wide banner with the same orange.', { files: ['youtube_banner.png'] }],
  ]],
  ['uploads', 'Is it good?', '2026-12-16', [
    ['is it good?', `The layout is clean, but the text on the left is too small to read. ${more('layout text margin contrast button', 500)}`, { mine: ['image_8df822.png'] }],
  ]],
];

/** Used while the rules were written. */
export const KNOWN = [
  { ask: 'the latest quote', message: 'can you get the latest quote from gemini and improvise it?', want: ['trust 0'] },
  { ask: 'acm assignment', want: ['acm 0'], also: ['acm 1'] },
  { ask: 'exam timetable', want: ['exam 0'], also: ['exam 1'] },
  { ask: 'my study plan', want: ['exam 1'], also: ['exam 0', 'exam 2'] },
  { ask: 'bakery website', message: 'get my bakery website from gemini', want: ['bakery 0', 'bakery 1'], files: ['index.html', 'style.css', 'script.js'] },
  { ask: 'bakery website files', message: 'get my bakery website files from gemini', want: ['bakery 0'], also: ['bakery 1'], files: ['index.html', 'style.css', 'script.js'] },
  { ask: 'what arjun loves to eat', message: 'what does arjun love to eat', want: ['weekend 1'], also: ['oslo 0'] },
  { ask: 'where is arjun', message: 'where is my friend arjun', want: ['oslo 0'], also: ['weekend 1'] },
  { ask: 'doomsday image', message: 'get me the doomsday image from gemini', want: ['doom 0'], also: ['doom 1'], files: ['spider_doomsday.png'] },
  { ask: 'resume', want: ['resume 0'], also: ['resume 1'] },
  { ask: 'resume pdf', message: 'get my resume pdf from gemini', want: ['resume 0'], also: ['resume 1'], files: ['Resume_2026.pdf', 'resume_old.pdf'] },
  { ask: 'python file for photos', message: 'get the python file for photos from gemini', want: ['photos 0'], files: ['sort_photos.py'] },
  { ask: 'java file of the bank account', message: 'get my java file of the bank account from gemini', want: ['bank 0'], also: ['bank 1'], files: ['BankAccount.java'] },
  { ask: 'dbms normalization', want: ['dbms 0', 'dbms 1', 'dbms 2'] },
  { ask: 'paneer recipe', want: ['dinner 0'], also: ['dinner 1'] },
  { ask: 'wifi password blue door cafe', want: ['mixed 1'] },
];

/** Never looked at while the rules were written. They only tell whether the rules also work for other questions. */
export const HIDDEN = [
  { ask: 'goa budget', want: ['trip 0'], also: ['trip 1'] },
  { ask: 'login 403', want: ['login 0', 'login 1'], also: ['login 2'] },
  { ask: 'gaming headset', want: ['headset 0'], also: ['headset 1'] },
  { ask: 'essay about bees', want: ['bees 0'], also: ['bees 1'] },
  { ask: 'photosynthesis summary', want: ['bio 0'], also: ['bio 1'] },
  { ask: 'coral reef paper', want: ['reef 0'], also: ['reef 1'] },
  { ask: 'coral reef pdf', message: 'get the coral reef pdf from gemini', want: ['reef 0'], also: ['reef 1'], files: ['document(3).pdf'] },
  { ask: 'hr interview questions', want: ['hr 0'], also: ['hr 1'] },
  { ask: 'teachers day poem', want: ['poem 0'], also: ['poem 1'] },
  { ask: 'latest phone recommendation', message: 'what was the latest phone recommendation', want: ['phone2 0'], also: ['phone2 1'] },
  { ask: 'which phone should i buy', want: ['phone2 0'], also: ['phone1 0', 'phone2 1'] },
  { ask: 'motivational quotes', want: ['notebook 0'], also: ['notebook 1'] },
  { ask: 'invoice for meera', want: ['invoice 1'], also: ['invoice 0'] },
  { ask: 'invoice pdf for ravi', message: 'get the invoice pdf for ravi from gemini', want: ['invoice 0'], also: ['invoice 1'], files: ['Invoice_Ravi.pdf'] },
  { ask: 'robot story', want: ['robot 0', 'robot 1', 'robot 2'] },
  { ask: 'workout plan', want: ['gym 0'], also: ['gym 1'] },
  { ask: 'how much protein', want: ['gym 1'], also: ['gym 0'] },
  { ask: 'octopus logo', message: 'get the octopus logo image from gemini', want: ['octo 0'], also: ['octo 1', 'octo 2'], files: ['octopus_logo.png', 'octopus_logo_plain.png'] },
  { ask: 'gpu offload', want: ['local 3', 'local 4'], also: ['local 2'] },
  { ask: 'squeaky door', want: ['bees 2'] },
  { ask: 'bus list does not load', want: ['bus 0'] },
  { ask: 'burger page html', message: 'get the burger page html from gemini', want: ['burger 0'], also: ['burger 1'], files: ['burger.html', 'burger.css'] },
];
