# Phone Drop

Move files between your phone and your computer over Wi-Fi. Start the server, scan the QR code, and a page opens in the phone's browser: send files from it, or download the ones you put in a folder. Nothing to install on the phone, no account, no cloud.

```bash
npm install
npm start
```

A QR code appears in the terminal. With the phone on the same Wi-Fi as the computer, scan it with the camera and the transfer page opens.

- **Phone → computer:** pick files on the page. They are saved to `~/PhoneDrop`.
- **Computer → phone:** put files in `~/PhoneDrop`. They show up on the page; tap one to download it.

Made for an Android phone and a Mac, which is what it is used with. It is a plain web page served on your network, so other phones and systems with Node should work too, untested. The page is in Portuguese (pt-BR).

## Options

| Variable    | Default       | Description                     |
| ----------- | ------------- | ------------------------------- |
| `PORT`      | `8080`        | Port of the server              |
| `SHARE_DIR` | `~/PhoneDrop` | Folder shared with the phone    |

```bash
PORT=9000 SHARE_DIR=~/Downloads/phone npm start
```

Requires Node 20 or later.

## Access and security

- Every request needs a random token, which the QR code and the printed link carry (`?t=...`); the page then keeps it in an `HttpOnly` cookie. The token is saved in `~/.phone-drop-token` (readable only by you), so the same link keeps working after a restart. Delete that file to get a new one.
- The server listens on your local network over plain HTTP: the traffic is not encrypted, and anyone on the same network who gets the link can use it. Use it on a network you trust, and stop it with `Ctrl+C` when you are done.
- Uploaded names are reduced to a plain file name (no folders, no hidden files), and a file never overwrites another: a copy gets ` (1)`, ` (2)`... Downloads are limited to the files directly inside the shared folder.
- On macOS, the first run may ask to allow incoming connections for Node. Allow it.

If the phone shows "Não autorizado", open the full link printed in the terminal (with `?t=...`) or scan the QR code again.

## How it works

One Node server with no framework (`src/server.ts`): `busboy` streams uploads to disk, `qrcode-terminal` prints the link, and the page (`src/ui.ts`) is a single HTML file with a few lines of JavaScript.

## License

[MIT](LICENSE)
