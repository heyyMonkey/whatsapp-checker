# WhatsApp Checker

So basically, it's a WhatsApp number checker. It's mostly useful for vibecoders when you have a list of numbers from, for example, Google Maps and need to check whether they're on WhatsApp or not. I also added `dir /s` so it looks like a hacker app 😈

![WhatsApp Checker screenshot with made-up numbers](docs/screenshot.png)

> [!WARNING]
> This uses an unofficial WhatsApp connection ([Baileys](https://github.com/WhiskeySockets/Baileys)) and breaks WhatsApp's terms. Your account can get banned, so use a spare number. Not affiliated with WhatsApp or Meta.

## Features

- Check one number or a list of up to 100 per run
- Cleans up spaces, brackets and dashes, and removes duplicates
- Never shows a connection error as "not on WhatsApp"
- Copy any number that is on WhatsApp with one click
- Download the results as a CSV file for Excel
- Doesn't send messages to anyone

## How to run (Windows)

1. Install [Node.js](https://nodejs.org) 20 or newer.
2. Download this project: **Code → Download ZIP**, then unzip it.
3. Double-click `start.bat`. The first run downloads the libraries.
4. Scan the QR code: WhatsApp on your phone → **Linked devices** → **Link a device**.
5. Paste the numbers, one per line, and press **Ctrl+Enter**.

On macOS or Linux, run `npm install` and `npm start`, then open http://127.0.0.1:3477.

## Results

| Shown in the app | Meaning |
| --- | --- |
| `[+] yes` | On WhatsApp |
| `[-] no` | Not on WhatsApp |
| `[!] invalid number` | Invalid number |
| `[?] could not check` | Could not check |

## Good to know

- Write numbers with a `+` and the country code. An 11-digit number that starts with `8` is treated as Russian (`+7`).
- There is a 2–5 second pause between numbers, so 100 numbers take about 6 minutes.
- The fast scrolling text on the right is just decoration. Only the highlighted lines are real results.

## Privacy

The app runs on your computer. The numbers are sent only to WhatsApp to check them. Your WhatsApp login is saved in the `data` folder: **never share or upload that folder**. The "Disconnect" button logs out and deletes it.

## Tests

```
npm test
```
