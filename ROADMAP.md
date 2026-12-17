# Roadmap

What is planned for Tagvertor, in order. There are no dates, and the order can change with what users ask for. For what is already done, see the [changelog](CHANGELOG.md).

```mermaid
%%{init: {"theme": "base", "themeVariables": {"lineColor": "#888888", "textColor": "#111111", "cScale0": "#f0a04b", "cScaleLabel0": "#111111", "cScaleInv0": "#888888", "cScale1": "#7cc4a4", "cScaleLabel1": "#111111", "cScaleInv1": "#888888", "cScale2": "#8db8e8", "cScaleLabel2": "#111111", "cScaleInv2": "#888888", "cScale3": "#c9c9c9", "cScaleLabel3": "#111111", "cScaleInv3": "#888888"}}}%%
timeline
    Next - Reliability : Export and import variables : Tests on Windows and macOS : Tests with HTTP/2
    Then - Daily use : Your own tags : Favourite and recent tags : Converter to Replay : Variables per project
    Later - More tags : Charsets and JSON : Brotli : More hashes : JWT with RSA and ECDSA keys
    If requested : Conditions : Fake data : Classical cipher tools
```

## Next: reliability

| Change | Why it helps |
|---|---|
| Export and import variables and enabled hosts | Updating can mean uninstalling first, which loses them today |
| Test on Windows, macOS and the desktop app | So far, tested only on Linux, in the browser |
| Test HTTP/2, and saved variables after a Caido restart | Not tested yet |
| Run every recorded test case in a real Caido before each release | Done by hand today |

## Then: daily use

| Change | Why it helps |
|---|---|
| Your own tags, made from existing ones | Save a chain such as `base64` then `urlencode` under one name |
| Favourite and recent tags at the top of the list | Less searching |
| Send text from the converter to Replay | Less copying |
| Variables for one project only | A client's token cannot be used on another target by mistake |

## Later: more tags

| Change | Tags |
|---|---|
| Charsets and JSON | `charset_convert`, `json_parse`, `chunked_dec2hex` |
| Compression | `brotli_compress`, `brotli_decompress` |
| Hashes | The ones people ask for, such as `md4` and `whirlpool` |
| JWT with RSA and ECDSA keys | `jwt` with RS256 and ES256 |

## If requested

Conditions (`check`), fake data, and classical cipher tools such as `affine_encrypt`.

## Not planned

**Tags that run code or read files** (`python`, `system`, `read_file`...). A web page open in your proxied browser can put tags in its own requests to a host you enabled. With these tags, it could run commands on your machine.

## Have your say

[Open an issue on GitHub](https://github.com/novakele/tagvertor/issues) to ask for something or to say what matters most to you. If you report a bug, please remove real hosts, tokens and client data first.
