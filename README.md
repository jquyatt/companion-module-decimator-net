# Companion module: decimator-net

An unofficial, project-specific Companion connection that consumes the local `decimator-net` HTTP API. USB ownership, polling, register decoding, and control writes remain in `decimator-net` and its `decimctl` dependency; this module only makes HTTP requests.

## Prerequisites

- Run `decimator-net` on the same Mac as Companion. Its default API is `http://127.0.0.1:8765` and binds to loopback.
- Enter the device serial shown in `/api/status` for each connection. Use one Companion connection per converter.
- Only run one USB polling owner. Close UCP while exercising writes to avoid FTDI contention.

## Development

Install dependencies once, then run the TypeScript watcher:

```sh
npm install
npm run dev
```

In the Companion launcher, enable **Developer Modules** and set **Developer Modules Path** to the folder containing this project. For example, if the checkout is `companion-module-dev/companion-module-decimator`, select `companion-module-dev` as the path. Companion watches that directory and restarts connections using this module when its built files change. Keep `npm run dev` running while editing. To produce an offline import package instead, run `npm run package`.

The actions cover every control endpoint currently exposed by `decimator-net`: HX routing/output/scaler controls, TPG and test audio, embedded audio-pair routing, overlay palettes including No Signal colours, up-to-16-character UMD text, setup, audio meters, all four Aspect controls, graticules, and LX output mode. The module provides online/input-lock feedbacks plus service-poll, USB-discovery, and selected-device read-error feedbacks and variables. HX-only or LX-only actions are shown according to the selected device. Pattern, scaler-format, tone, filter, audio-pair, audio-meter, No Signal colour, palette, and Aspect choices come from the status API where available.

Genlock is not a documented MD-HX V2 control and is out of scope for that model. UMD text accepts up to 16 printable ASCII characters and pads short labels with spaces in the device's fixed 16-byte field. Host-USB readback verified this storage behavior. A front-panel test confirmed that a NUL byte terminates the rendered overlay while the bytes after it remain stored; replacing that byte with a double quote revealed the suffix in both QuickTime and Companion. Visual verification of the full character repertoire and short-label rendering remains open. The module exposes both the raw 16-byte UMD hex field and an escaped text view so non-printable bytes do not disappear in Companion's variable page. The service verifies every write against fresh readback.

Firmware updating is outside this project's scope. The module reports the device firmware version but does not install firmware.

The HTTP contract is currently the `/api/status` snapshot and the existing `/api/{hx,lx}/...` POST endpoints in `decimator-net`. No USB or undocumented device protocol is implemented here.

Configuration profiles use an explicit `Apply configuration profile (JSON)` action. Export a version 1 profile from the web panel's Setup page, then paste it into the action. The action targets only the connection's configured serial, applies steps in order through the same verified setters, and reports completed steps and errors in the `profile_apply_result` and `profile_apply_error` variables. A failed profile can leave earlier steps applied; inspect the result before retrying. See the service's [profile format](../../../../decimator-net/docs/config-profile-format.md).
