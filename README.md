# Tagvertor

[Hackvertor](https://github.com/hackvertor/hackvertor)-style tags for [Caido](https://caido.io). Write `<@base64>hello</@base64>` in a request and the server receives `aGVsbG8=`. You keep editing the readable version.

![Select text, insert a base64 tag, and send the request](docs/images/demo.gif)

- [Convert your first request](#convert-your-first-request)
- [See what will be sent](#see-what-will-be-sent)
- [Everyday use](#everyday-use)
- [Recipes](#recipes)
- [Something is not working](#something-is-not-working)
- [Install](#install)
- [All tags](docs/TAGS.md)
- [Roadmap](ROADMAP.md)

## Convert your first request

Tagvertor only touches requests to **hosts you enable**. Until you enable one, tags are sent exactly as you typed them.

1. Open a request in **Replay**.
2. Select the text you want to encode.
3. Click **Insert tag**, next to **Send**.
4. The first time, the window says that tags to this host are not converted yet. Click **Enable this host**.
5. Type part of a tag name, such as `base64`. The bottom of the window previews the result. Press <kbd>Enter</kbd>.
6. Click **Send**.

The animation at the top of this page shows these steps.

### Enable hosts ahead of time

Open **Tagvertor** in the sidebar, then **Setup** (1). Type a host (2) and click **Enable host** (3).

![The Setup tab with the host field and the Enable host button marked](docs/images/setup.png)

| You type | What is converted |
|---|---|
| `shop.example.com` | That host, on any port |
| `*.example.com` | Every subdomain, but **not** `example.com` itself |
| `*` (the **Every host** switch, turned **On**) | Everything. Read the warning below first |

> [!WARNING]
> Enabled hosts are converted for Replay, Automate **and your proxied browser**. With every host enabled, any page you visit could put tags in its own requests, for example `<@get_token/>` to read one of your variables. Enable only your targets.

### Follow a Caido scope

Instead of keeping a separate host list, Tagvertor can mirror a **Caido scope**. In **Setup**, turn on **Follow a Caido scope** and pick one. The scope's included hosts become the enabled hosts, and Tagvertor keeps them in step as you edit the scope or switch to another — the host list turns read-only while following.

![The Setup tab following a Caido scope: the switch on, a scope chosen, and the hosts read-only from it](docs/images/setup-scope.png)

- A scope entry Caido's upstream rule can't express — an IP range or IPv6 address — is **left out**, and Setup lists exactly which. A `host:port` such as `shop.test:8443` is kept but matched on the host (`shop.test`), on any port, because the rule has no port.
- Updates to a scope's hosts are picked up when you switch scopes or reopen the Tagvertor page, not the instant you type them in Caido.
- If the followed scope is deleted, following stops and its last hosts stay enabled, so conversion never silently widens.

Turn the switch off to go back to the manual list; the hosts from the scope stay as ordinary entries you can edit.

## See what will be sent

**Before sending, one tag:** hover over it in Replay.

**Before sending, the whole request:** turn on the Tagvertor view. You only do this once.

1. In Replay, click **+** next to **Pretty** and **Raw**.

   ![The + button next to the Pretty and Raw views](docs/images/viewmode-1.png)

2. Tick **Tagvertor** and close the window.

   ![The list of view modes with the Tagvertor checkbox](docs/images/viewmode-2.png)

3. Click the new **Tagvertor** view to see the converted request. Random values and timestamps will differ in the real one.

   ![The Tagvertor view showing the converted request](docs/images/viewmode-3.png)

**After sending:** open **Tagvertor → Sent**. It compares what you wrote with what the server received. Your tags are in orange, and what each one became is in green, in the screenshot too.

![The Sent tab with the original and converted request side by side](docs/images/sent.png)

### Take a screenshot for a report

1. In the **Sent** tab, click the request.
2. Make it fit, with the settings in the panel on the left:
   - **Layout**: **Stacked** shows the two requests one above the other, **Side by side** next to each other.
   - **Pane size**: **Match**, the default, gives both requests one size: the same width when stacked, the same height side by side. **Fit** makes each one only as big as its text.
   - **Focus**: **On** hides what your tags did not touch: other headers, other cookies, and long values such as `__VIEWSTATE`. It says how much it hid. To choose the headers yourself, click **Headers…** and pick **Show** or **Hide** for each; **‹ Settings** takes you back.
   - **Line numbers** numbers each line as in the request. With Focus, the numbers jump over the hidden lines, so readers can see that something was left out. On at first.
   - **Columns** wraps the text after that many characters, 120 at first. The size of the text does not change. Empty the field to use the full width. In a narrow window, lines wrap earlier.

   ![The Sent tab with Focus on and the requests stacked](docs/images/sent-focus.png)

3. Click **Screenshot…** at the bottom, then **Copy** or **Save**.

   ![The Screenshot window with a preview of the image](docs/images/screenshot.png)

The image shows both requests as they are on screen, plus any text you would have to scroll to see. It starts in Caido's colours. **Theme: Light** gives dark text on white, which saves ink when printing, and **Frame: Off** removes the window around the requests if your report has its own. Everything is made inside Caido: nothing is uploaded.

**Copy** is greyed out if Caido is not opened on `localhost` or over HTTPS, because browsers do not allow it. Right-click the preview and choose **Copy image** instead, or use **Save**.

> [!WARNING]
> The image also shows the tokens and client data in the request. Check it before you share it.

Caido remembers these settings for other requests. None of them changes what is sent.

**For requests from your browser:** HTTP History and Intercept have the same Tagvertor view. Select a request that contains a tag, then turn the view on once in each page, with the same **+** button. It does not appear for requests without tags.

![The Tagvertor view of a request in HTTP History](docs/images/history.png)

In HTTP History, the view converts the request again, so random values and dates differ from what was sent. In Intercept, it shows the request as it arrived, without your edits.

> [!NOTE]
> Caido stores the request **as you typed it**, tags included. That is normal. The Sent tab is where you see the real one.

## Everyday use

### Insert tags

| How | Where |
|---|---|
| **Insert tag** button | Replay toolbar |
| <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>H</kbd> | Any editable request |
| Right-click → **Plugins → Tagvertor** | Any request |
| Type it yourself | Known tags are highlighted; misspelled ones get a wavy underline |

![The right-click menu opened at Plugins, then Tagvertor](docs/images/menu.png)

The right-click menu also has:

- **Convert selected tags now** replaces the tags with their result in the editor.
- **Decode selection** works out the encoding (URL, HTML, hex, Base64, escapes) and shows the decoded text. It also works on responses. Base64 is read even without its final `=`, which a double-click often leaves out.
- **Open in Tagvertor** sends the selection to the converter.

### Convert text without sending anything

Open **Tagvertor → Convert**. The tags are listed on the left: click one to wrap the selected text, or all of it if nothing is selected.

![Wrapping a payload in base64 and then URL encoding](docs/images/converter.gif)

### Reuse tokens and keys

Save a value in **Tagvertor → Variables**, with the form on the left, then use `<@get_name/>` in any request. The form shows the tag to use as you type the name. When a token expires, change it in one place.

![The Variables tab with a saved token](docs/images/variables.png)

Variables are shared by all your projects and stored unencrypted on the machine that runs Caido. Delete a client's tokens when you finish working for them.

### Back up hosts and variables

Uninstalling Tagvertor, for example to update it, removes your enabled hosts and variables. Save them to a file first, and load them back after.

**Export:**

1. Open **Tagvertor → Setup** and click **Export** (1), under **Back up and restore**.
2. Tagvertor warns you, every time, that the file may contain secrets: your variables are saved in it as plain text. Click **Export file** (2) to save `tagvertor-settings-<date>.json`, or **Cancel**.

   ![The export warning: this file may contain secrets, with the Export file button](docs/images/export.png)

Keep the file private, like a password: do not commit it, attach it to a report or share it. Delete it once you no longer need it.

**Import:**

1. Click **Import** (1) and choose the file.
2. Tagvertor lists what would change: hosts to enable, variables to add, and variables whose value would be **replaced**. It also lists what is already the same, and any entry it skipped and why. Nothing changes yet.
3. Click **Import** (2) to apply it, or **Cancel**.

   ![The import preview: enable staging.shop.test, add api_key, replace token, with the Import button](docs/images/import.png)

Import adds hosts to the ones already enabled and never removes any. A variable with the same name gets the value from the file, and the preview says so before you confirm.

### Tag syntax

| Form | Example |
|---|---|
| Around text | `<@base64>hello</@base64>` |
| With arguments | `<@hmac_sha256('key')>hello</@hmac_sha256>` |
| No content needed | `<@uuid/>` |
| Nested, innermost first | `<@urlencode><@base64>hello</@base64></@urlencode>` |
| Tag inside an argument | `<@hmac_sha256('<@get_key/>')>hello</@hmac_sha256>` |

Text arguments go in single or double quotes. Tag names are case-sensitive. [See all tags](docs/TAGS.md).

### Coming from Hackvertor?

Paste your payloads as they are: tag names, argument order and results are the same. [The differences are listed below](#compared-with-hackvertor).

## Recipes

**Sign the request body.** `context_body` is the body after its own tags were converted, so the signature matches what is sent:

```http
X-Signature: <@hmac_sha256('my-key')><@context_body/></@hmac_sha256>
```

**Sign a fresh JWT on every send:**

```http
Authorization: Bearer <@jwt('HS256','secret')>{"sub":"admin","iat":<@timestamp/>}</@jwt>
```

**Use the same random value twice:**

```http
X-Id: <@set_id><@uuid/></@set_id>
X-Id-Copy: <@get_id/>
```

`set_` prints the value and remembers it. To remember it without printing, put it inside `<@remove_output>`.

**Send a new number each time:** `<@increment_var('order',1000)/>` sends 1000, then 1001, and so on.

**Encode Automate payloads.** Put the placeholder inside the tag, for example `<@base64>§admin§</@base64>`, where `§` marks the placeholder you set with the **+** button. Then open Automate's **Preprocessors** tab and remove **URL Encode** if you do not want it: it runs before the tag and would encode the payload twice.

**Edit a SAML message.** Wrap the `SAMLRequest` or `SAMLResponse` value in `d_saml` and use **Convert selected tags now** to read the XML. Change it, then wrap it in `saml` to send it in a URL:

```http
GET /sso?SAMLRequest=<@saml><samlp:AuthnRequest ID="x"/></@saml> HTTP/1.1
```

For a form (POST), messages are usually not compressed: use `<@urlencode><@base64>...</@base64></@urlencode>` instead of `saml`.

**Encrypt a value with AES:** `<@aes_encrypt('16-byte-key-here','AES/CBC/PKCS5Padding','16-byte-iv--here')>text</@aes_encrypt>` sends Base64.

**Send a one-time code:** `<@totp('JBSWY3DPEHPK3PXP')/>`

## Something is not working

| What you see | What to do |
|---|---|
| The server receives `<@base64>...` | The host is not enabled. Check **Tagvertor → Setup**. `*.example.com` does not cover `example.com`. |
| HTTP History still shows tags | Normal. Open **Tagvertor → Sent** to see the converted request. |
| "Tag sent without converting" | The message names the tag and the reason. Failed and misspelled tags are sent as typed. |
| A tag has a wavy underline | Tagvertor does not know that name. Check the spelling in the [tag list](docs/TAGS.md). |
| **Install Package** is greyed out | You reached your Caido plan's plugin limit, shown at the top of the Plugins page. Guests can install one plugin. Remove another plugin or sign in. |
| Automate payloads are encoded twice | Remove the **URL Encode** preprocessor in Automate. |
| The browser's URL bar does not convert tags | Browsers encode `<` in addresses. Put the tag in Replay instead. |
| `Content-Length` is wrong | Tagvertor corrects it only if it was right before conversion, so request smuggling tests keep their wrong length. Caido has its own setting for this in Replay's gear menu. |
| You need AES output as hex or raw bytes | `aes_encrypt` prints Base64. For raw bytes, put it inside `d_base64`. For hex, put that inside `hex`. |

**To update:** install the new zip the same way. If **Install Package** is greyed out, uninstall Tagvertor first. If you still see the old version, reload the page with <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>R</kbd>. Uninstalling removes your enabled hosts and variables: [export them](#back-up-hosts-and-variables) first, then import the file after installing.

## Compared with Hackvertor

Tag names, argument order and results follow Hackvertor, so you can paste payloads as they are. The tests compare over 100 payloads with the output of Hackvertor 2.2.70. This is a new implementation, not a translation of the Java code, and it is not affiliated with Hackvertor or Caido.

**What works differently**

- A failed tag is sent as typed and reported, instead of being replaced by an error message or nothing.
- `auto_decode` prints the decoded text. Hackvertor wraps it in the tags that encode it again.
- `split_join` splits on the exact text you give, not on a regular expression.
- `js_string` also escapes `'` and `` ` ``.
- `jwt` signs your JSON exactly as typed, even if it is invalid.
- Classical ciphers such as `rail_fence_encrypt` keep spaces and capitals.
- `arithmetic` keeps decimals.
- `increment_var` and the `context_` tags need no permission. Extra permission arguments are ignored.

**Not included yet**

| Kind | Tags |
|---|---|
| Code, files and network | `python` `javascript` `java` `groovy` `ai` `system` `read_file` `read_url`, custom tags, the tag store |
| Compression | `brotli_compress` `brotli_decompress` `bzip2_compress` `bzip2_decompress` |
| Hashes | `md2` `md4` `sm3` `tiger` `whirlpool` `gost3411` `ripemd128` `ripemd256` `ripemd320` `skein_...` |
| Cipher tools | `affine_...` `substitution_...` `xor_getkey` `guess_key_length` `index_of_coincidence` `is_like_english` |
| Conversion | `charset_convert` `json_parse` `chunked_dec2hex` `unicode_alternatives` `php_non_alpha` `auto_decode_partial` `auto_decode_no_decrypt` |
| Other | `check` `random_unicode` `random_hex_mixed`, fake data (`fake_...`), AES with `CFB8` |

Tag Automator and Jigsaw Mode are not included either. Tags that are not supported get a wavy underline in Replay.

## Install

You need Caido. Tagvertor was tested on version 0.60.1, on Linux and Windows.

1. [Download `plugin_package.zip`](https://github.com/novakele/tagvertor/releases/latest/download/plugin_package.zip), always the latest version ([what's new](https://github.com/novakele/tagvertor/releases/latest)). **Do not unzip it.**
2. In Caido, open **Plugins** in the left sidebar (1), then click **Install Package** (2) and choose the zip.

   ![The Plugins page, with the sidebar entry and the Install Package button marked](docs/images/install.png)

3. Open the **Installed** tab. Tagvertor should be listed, and a **Tagvertor** entry appears at the bottom of the left sidebar.

   ![Tagvertor in the list of installed plugins](docs/images/installed.png)

No release yet, or you want the latest code? [Build the zip yourself](#build-from-source).

## Build from source

You need Node 22 or later and pnpm 10.20.0. With [mise](https://mise.jdx.dev), `mise install` gets both.

```bash
git clone https://github.com/novakele/tagvertor.git
cd tagvertor
pnpm install
pnpm build
```

Install `dist/tagvertor-<version>.zip` as described in [Install](#install).

| Command | Purpose |
|---|---|
| `pnpm test` | Run the engine tests |
| `pnpm typecheck` and `pnpm lint` | Check the code |
| `pnpm watch` | Rebuild on change, for Caido's DevTools plugin |
| `pnpm docs:tags` | Regenerate `docs/TAGS.md` |

The conversion engine is in `packages/shared`, the part that rewrites requests is in `packages/backend`, and the interface is in `packages/frontend`. To release, set the version in `caido.config.ts` and `package.json`, add it to `CHANGELOG.md`, then push a tag with the same number, such as `0.1.2`. GitHub builds, signs and publishes it.

## Credits

The tag idea and syntax come from [Hackvertor](https://github.com/hackvertor/hackvertor) by Gareth Heyes. Hashing and AES use [noble](https://paulmillr.com/noble/), and compression uses [fflate](https://github.com/101arrowz/fflate). See [third-party notices](THIRD_PARTY_NOTICES.md).

[MIT licence](LICENSE). Use it only on systems you are allowed to test.
