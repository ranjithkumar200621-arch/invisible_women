# The Invisible Woman

A Tamil voice and text guide to the Kalaignar Magalir Urimai Thittam. The basic check covers age and residence. It points applicants to e-Sevai for current application instructions and full eligibility.

## Run locally

Use Node.js 24.

```sh
npm ci
npm run dev
```

Open http://localhost:3000. Tap **கேட்கத் தொடங்கு**, then **ஆம், தமிழ்நாடு**. Say `25` using the microphone or enter it under **தட்டச்சு**. Say `அடுத்து` or tap the next button to hear what to bring and where to ask for help.

Text chat works without credentials. Add `SARVAM_API_KEY` to `.env.local` for audio transcription and server-side speech playback. The browser can also read replies aloud if it has a Tamil voice. `AWS_BEARER_TOKEN_BEDROCK` is optional for free-form intent and answer extraction.

The app keeps answers in the active browser tab and sends them with each turn. Refreshing the page starts a new conversation.

```sh
npm test
npm run build
```
