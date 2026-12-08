# Pokiwar browser runtime

The browser app imports the wasm-bindgen module in `dist/`. Keeping that runtime with
the bridge lets the standalone app and the repository's Node build run from a frozen
install. It runs the same Rust core as the native tests.

After changing the core or bridge, regenerate the module from the repository root.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-bindgen-cli --version 0.2.130 --locked
node crates/pokiwar-combat-wasm/build-browser.mjs
```

Commit the regenerated `pokiwar.js`, `pokiwar.d.ts`, and `pokiwar_bg.wasm`. The bridge
carries the reducer state as opaque JSON text and sends the hash as a decimal string
so every bit of the Rust `u64` values survives a browser round trip.
