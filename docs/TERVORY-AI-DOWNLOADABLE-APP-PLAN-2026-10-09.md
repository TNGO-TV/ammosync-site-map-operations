# Tervory AI — what it takes to ship a downloadable app

9 October 2026

This is the plan for **Tervory itself** as something a person installs, the way they install Cursor. It is not a plan for Cline, and it is not the unverified VSCodium page already on the site. Those are leftovers. We do not wrap them and call it a product.

There is a second, later meaning of “app”: the site or small application Tisan builds for a client’s business. That is covered at the end. It is not the first download.

AmmoSync is one client. Case studies stay. Radix is the browser. We charge for Tervory and for the agents, and we take a margin on usage at partner rates. We are not reselling someone else’s chatbot.

---

## What the installed app is

The person downloads Tervory, signs in, and works in one window: a conversation, their files, and the results. They type who they are and what the business is. The computers go to work. They can leave and come back. They never log into a server and they never paste a command.

The heavy work stays in our cloud. Tisan, Base, Tiger, Market Lab and Radix already live on the boxes. The app is how a client reaches them. It is not a second copy of those computers on their laptop.

Sign-up in the browser can stay for people who will not install anything. The download is the real product. If the website cannot already do the job, the installer is only another empty box.

---

## What must already be true

Do not build an installer on top of the present control room. That page is mock review and leftover copy. If we package that, we have shipped the problem.

Before anyone downloads Tervory, these things have to work in the signed-in site:

1. A client account, not only the owner’s Google login.
2. One conversation that answers, and is still there when they return.
3. The new-business form: name, idea, industry, and whatever else they give us.
4. At least Tisan answering in that conversation. Then Radix looking at a web page. The others follow the build plan we already wrote.
5. A way to take money for Tervory and for an agent run, even if the first testers are free.

If those are missing, the download button is dishonest.

---

## What the person gets on disk

A signed installer from tervory.com/download.

**Windows first.** That is the machine you are on. Then a Mac build. Then Linux. We do not start with three stores and three code-signing dramas at once.

Inside the app:

- Sign in with Google or email, same account as the website.
- The new-business form, the first time.
- The conversation, with the preview link and the work from each computer.
- A folder on their machine they can open, the way Cursor opens a project. First version can be “Tervory files for this business.” Later they can point it at their own project.
- Connect GitHub, when we have that. Connect a domain, later.
- Updates that arrive on their own. They should not download a new file from a chat.

What is not in the installer:

- Model keys.
- SSH keys.
- Cline.
- A copy of Hermes.
- A lecture about Boston or Cape Town.
- A button that says the editor is unverified.

---

## What stays in our cloud

The five computers, Radix’s browser, Tank, the partner keys, billing, and the long-running jobs. The laptop talks to Tervory over HTTPS. If the laptop is shut, the job can still finish and be there when they open the app again.

We do not run Tiger or harvest on their PC. We do not put a national database on their disk.

---

## Accounts, money, and the law

A downloadable app makes this a real software business, not a private owner page.

- Client accounts, with a way to revoke them.
- Terms of use and a privacy notice on the download page, before the file.
- The same partner story we already agreed: we sell Tervory, we pay the model companies at partner rates.
- A paid plan, or a clear free trial, before we invite strangers. Usage has to be metered or we will pay their token bill.
- Apple and Microsoft will ask for a company, a privacy URL, and a signing identity. That is the Tervory entity, not AmmoSync.

---

## Signing, stores, and trust

Windows will refuse or scare people if the file is not signed. We need an Authenticode certificate in the Tervory company name, and we need to timestamp every build. SmartScreen calms down after enough clean installs; until then people will see a warning. That is normal. We do not tell them to “click more info” in a support email as the product.

Mac needs an Apple Developer account, a signed app, and notarization. Without notarization, Gatekeeper blocks it.

Linux can be a simple archive or a `.deb` once Windows and Mac work. Stores (Microsoft Store, Mac App Store) are optional and slow. The first honest path is a file on our own site, with a checksum published next to it.

Auto-update must be signed too. An updater that pulls unsigned bits is worse than no updater.

---

## How we build and ship it

One repository for the app, under Tervory, not inside an AmmoSync tree. The website and the app share the same sign-in and the same conversation API. We do not grow a second product with a second login.

A build machine produces the Windows installer on every named release. You download that build and try it on your laptop. We do not ask you to compile it.

Version numbers are real. Each download page says the version, the date, and what it can actually do. If Tisan cannot build a preview yet, the page does not claim it can.

---

## Order of work

**First.** Make the website honest: client login, one working conversation, the business form. That is already the start of the build plan.

**Second.** A Windows installer that opens that same product in its own window, signed, with auto-update. First testers are you and one case-study client. If they still need to open a browser or a terminal, the app failed.

**Third.** A folder on disk that belongs to that business, and files that appear there when Tisan has made them. Leave and reopen in the app, not in a browser tab.

**Fourth.** The Mac build, signed and notarized.

**Fifth.** Linux, if we still want it.

**Sixth.** Only then, Tisan offering the *client’s* own installable (their shop app, their booking app). That is a different download, with their name on it. We do not promise it on day one.

Teach stays last, as before. We do not start Tiger or harvest to get an installer out.

---

## What we will not do

We will not ship the current `/app` inside Electron and call it Tervory.

We will not tell people to install VSCodium or Cline.

We will not put hop keys or model keys on a laptop.

We will not wait for every computer to be perfect before the first Windows build — but we will wait until Tisan actually answers. An installer that opens a dead page is Apollo talk in a `.exe`.

---

## When we may say “download Tervory”

When a person who is not you can install the Windows app, sign in, describe a business, and get a real result in the conversation without a single paste from us. Until then the download page does not exist.
