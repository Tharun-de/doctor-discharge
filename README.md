# Doctor Discharge 🏥

A prank "hospital" site: the patient is admitted for *Acute Friend-Avoidance Syndrome* and can only be discharged by booking a meeting.

Pure static: `index.html`, `style.css`, `script.js`. No build step. Hosted on GitHub Pages.

## Edit
- **All settings** (name, last-met date, WhatsApp number, tone, times, plans, Telegram) live in the `CONFIG` object at the top of `script.js`.
- **The WhatsApp preview title** is in the `<meta property="og:title">` and `<meta name="twitter:title">` tags in `index.html`. Keep the name in sync with `CONFIG.patientName`.
- Test the 60-second "auto-booked" banner faster by adding `?autobook=3` to the URL (3 seconds).

## Telegram
`CONFIG.telegramBotToken` and `CONFIG.telegramChatId` are placeholders. On a static site the token is **visible to anyone who views the page source**. Use a throwaway bot and revoke it when the prank is over: BotFather → `/revoke`.

## Deploy
```bash
git add -A && git commit -m "Update config" && git push
```
GitHub Pages rebuilds in about a minute.
