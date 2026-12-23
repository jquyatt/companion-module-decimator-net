# decimator-net for Companion: 0.2.0-beta.2

Unofficial Companion module for the separately installed decimator-net gateway.
This independent Companion prerelease pairs with gateway **0.2.0b78**.
Download the Companion module archive separately; you do not need a combined ZIP.
The module itself neither installs the gateway nor owns USB devices.
The UCP-derived expanded controls support both offline fixtures and explicit
opt-in mapped hardware-beta writes on qualifying devices. They are not
physical hardware validated. Read [HELP](companion/HELP.md) first.

## Install the beta module (Companion 5.1.x)

The package uses the Node 22 IPC runtime. In Companion's Modules page, choose
**Import module package** and select the independently released
`companion-decimator-net-0.2.0-beta.2.tgz`. Add a new decimator-net connection
in Connections, leaving any production connection untouched. Enable it only
after setting the desired gateway URL and serial. The fixture service and Companion interaction are covered by automated tests.
Use an isolated test configuration and verify the connection before testing.

See [release notes](RELEASE_NOTES.md) for the tested pairing and support boundaries.

## Offline test without hardware

With the matching gateway wheel installed in a virtual environment,
create a synthetic 512-byte image and start the loopback fixture service:

```sh
python -c "from pathlib import Path; p=Path('ucp-mqd-demo.bin'); f=p.open('xb'); raw=bytearray(b'GW'+bytes(510)); raw[0x7c]=0xa6; f.write(raw); f.close()"
python -m decimator_net.ucp_fixture --image MQD001=ucp-mqd-demo.bin --port 8766
```

Set the Companion connection URL to `http://127.0.0.1:8766` (actual printed
port) and serial to `MQD001`. Fixture actions and readback are in-memory,
with no USB writes or mutation of the image file. Stop the fixture when done.

For hardware validation, use the gateway's per-model off-air sweep and
reporting checklist. Stock UCP and the beta fleet scanner must not own
USB simultaneously. For authorized, off-air hardware, start the gateway in
its explicit live hardware-test mode and pin Companion to one device serial.
Enable the connection option **Enable experimental mapped live USB writes**.
Both gateway and module opt-in are required. The separate LIVE hardware beta
actions appear only for mapped, reversible fields that the gateway advertises.
Use the matching feedback to confirm current readback, record the baseline,
change one setting, independently observe the result, then restore it by
choosing the original value. If a request fails or readback disagrees, stop,
inspect the hardware and gateway outcome, and explicitly disable/re-enable
the module option only after it is safe. There are no automatic write retries.

Existing live MD-HX/MD-LX actions have separate scope and can affect
hardware. The firmware and native Load Defaults functions are not supported.

## Develop from source

Install Node.js 22 and the locked dependencies with `npm ci`, then run
`npm test` and `npm run package`. This module is MIT-licensed.
