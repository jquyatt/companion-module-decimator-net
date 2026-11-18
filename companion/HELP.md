# Decimator connection

This is the unofficial, project-specific `decimator-net` module. Connect it to a local `decimator-net` server on the same host as Companion and keep the server's default loopback binding when both run on one host. For remote use, configure a network access passphrase and bind the service to a trusted interface. Choose any printable ASCII passphrase; there is no minimum length or complexity rule, and weaker passphrases are easier to guess. HTTP does not encrypt the passphrase or API traffic, so use a private VPN or TLS proxy and do not expose the service to the public internet. Enter the same passphrase in this connection's secret field. Enter the device serial from `/api/status`; use one Companion connection per converter. Actions that change settings target the configured serial; HX actions require an MD-HX and LX output mode requires an MD-LX.

Actions cover the mapped HX routing, output, scaler, TPG, test-audio, setup, overlay, and Audio Meters controls, plus MD-LX output mode. Feedbacks report whether the selected device is online, whether SDI or HDMI input is locked, and whether service polling, USB discovery, or the selected-device read failed. Variables expose model, serial, custom name, firmware, input lock/format, routes, scaler and output configuration, overlay state, Audio Meters settings, sample time, and the matching error details.

Graticule controls (including the three observed geometry actions), all four Aspect menus, and the 16-character printable-ASCII UMD text field are available through the service. The variables `umd_text_bytes_hex` and `umd_text_escaped` expose the 16 stored UMD bytes and make non-printable codes visible. A front-panel test confirmed that NUL terminates the rendered overlay while later bytes remain stored; replacing NUL with a double quote revealed the suffix in QuickTime and Companion. Genlock, the complete UMD character repertoire, and shorter-label visual behavior remain unmapped. The web/service coverage notes record current evidence and remaining hardware checks.

Use `Export current configuration profile (JSON)` to read the selected device's mapped settings into the `profile_export_json` variable. This action does not write to the converter. `Apply configuration profile (JSON)` remains a separate explicit write action.

For either model, `Load observed MD-HX defaults profile (JSON)` or `Load observed MD-LX defaults profile (JSON)` reads that model's bundled profile into `observed_defaults_profile_json` and reports its result in `observed_defaults_profile_result`. Loading it does not change converter settings. Review the JSON in Variables. To apply it, add **Apply configuration profile (JSON)**, switch **Profile JSON** to expression mode, and select the same connection’s `observed_defaults_profile_json` variable using the variable picker. For a connection labeled `decimator_lx`, the expression is `$(decimator_lx:observed_defaults_profile_json)`. In plain text mode, paste the actual JSON. These profiles do not invoke the device's native Load Defaults command or restore unmapped settings. The MD-LX profile currently contains only its mapped output mode.

Firmware updating is outside this project's scope; the firmware variable is read-only.

The explicit **Apply configuration profile (JSON)** action accepts a version 1 `decimator-net-profile` JSON object exported by the web panel's Setup page. It targets only this connection's configured serial and exposes the outcome in `profile_apply_result` and `profile_apply_error`. Steps run in order through the service's normal validated setters; if a later step fails, earlier successful changes remain applied. Profile format: `docs/config-profile-format.md` in the `decimator-net` project.

The secret token is sent as a bearer credential for status polling, control actions, and profile application. Without a token, only a loopback-bound service can start.

## Button presets

Open Presets and select your Decimator connection. Each model has HDMI and SDI input indicators that show LOCKED, NO LOCK, or OFFLINE. The HX adds two HDMI monitor routes and two scaler effects. The LX adds one button per input to send it to both outputs. Active controls follow the converter's reported settings.

For an HX demo, feed the scaler a live picture with readable text and watch the HDMI output. Select **SCALER to HDMI**, tap **MIRROR** to reverse the lettering, then tap it again to restore the previous orientation. Try **UPSIDE DOWN** for a vertical flip. **HDMI IN to HDMI** shows the direct HDMI input for comparison.
