# Changelog

## [0.2.0]

- **SOAP tags.** `<@soap>` wraps XML in a SOAP 1.2 envelope Body, and `<@d_soap>` returns the inner XML of a SOAP envelope's Body (SOAP 1.1 or 1.2). A SOAP Fault or non-XML input is reported as an issue.

## [0.1.8]

- **ViewState tag.** `<@viewstate>` decodes an unencrypted ASP.NET ViewState (the LosFormatter / ObjectStateFormatter binary format) into a readable tree. Encrypted ViewState is opaque and is refused.
- **Pretty tags.** `<@json_pretty>` and `<@xml_pretty>` reindent a JSON or XML body by changing white space only.
- **Follow a Caido scope.** In Setup, mirror a Caido scope into the Upstream Plugins rule instead of listing hosts by hand. It re-syncs when you switch scopes, and scope patterns Caido can't accept as a plain host are dropped.

## [0.1.7]

- **New layout**, shared with BetterScreenshot: settings in a panel on the left, in groups, each choice a switch. Convert lists the tags on the left; Variables has its form on the left and shows the tag as you type a name; Setup is grouped into Hosts, Every host and Back up and restore
- **Sent**: Layout, **Pane size**, Focus, **Headers…**, Line numbers and Columns in the left panel. Pane size **Match** (default) gives both requests the same height side by side and the same width stacked; **Fit** keeps each its own size, on screen and in the screenshot. Headers opens over the panel with **Show** or **Hide** for each header. **Clear list** and **Screenshot…** at the bottom
- **Screenshot window**: Theme and Frame on the left, the image at its real size, Copy and Save at the bottom. Never taller than the screen
- **Every host** is now an Off / On switch in Setup
- **Tags in colour** in the Sent tab and its screenshots: orange as you wrote them, green for what the server received. The colours are Caido's own warning and success colours, in both themes

## [0.1.6]

- **Back up and restore** in the Setup tab. **Export** saves the enabled hosts and variables to a file, after warning every time that the file may contain secrets. **Import** shows what would be added or replaced before changing anything, so hosts and variables survive an uninstall

## [0.1.5]

- **Line numbers** in the Sent tab and its screenshots. With Focus, the numbers jump over hidden lines, so readers see that something was left out
- Screenshots always show **You wrote** before **Server received**. They could be drawn the other way around
- **Decode selection** reads Base64 without its final `=`, which a double-click often leaves out

## [0.1.4]

Made for putting requests from the Sent tab in a report.

- **Screenshot** makes an image of the two requests, with or without a window frame, in dark or light colours. Light saves ink when printing
- **Focus** hides the headers, cookies and long values that your tags did not touch, and says how much it hid. Click **Headers** to choose which ones to show
- Side by side, each request is only as wide as its longest line, so short requests sit close together
- The Sent tab can show **You wrote** above **Server received**, which is easier to capture for a report. Click **Stacked**. Caido remembers your choice
- **Columns** wraps the text at 120 characters, or any number you choose
- Requests are cut after 200,000 bytes in the Sent tab instead of 20,000, so a payload behind a large `__VIEWSTATE` is visible

## [0.1.3]

Three fixes. Please update: the first one affects everybody.

- After Caido restarted, tags were sent **unconverted** until you saved your hosts again. Tagvertor now reconnects by itself
- Insert tag sometimes put the tag at the top of the request instead of around the selected text
- Variables saved by a tag, such as `<@set_token(true)>`, were lost when Caido restarted

Also tested on Windows 11, with Caido's command-line version.

## [0.1.2]

Results now match Hackvertor. Its documentation differs from what it really does in several places, so 0.1.1 gave different results for some tags.

**New**

- `saml` and `d_saml`
- XSS tags: `iframe_data_url`, `iframe_src_doc`, `script_data`, `uppercase_script`, `template_eval`, `throw_eval`, `css_expression`, `behavior`, `datasrc`
- `css_escapes6`, `remove_newlines`, `set_variable` and `get_variable`
- Other names from Hackvertor, such as `burp_urlencode`, `d_jwt_get_payload`, `powershell` and `set_var`
- AES in CFB and OFB modes
- `xor_decrypt(3)` guesses a 3-character key
- `<@get_name>text</@get_name>` uses the text if the variable is not set
- Day and month names, and time zone offsets, in `date`
- The converted view is also in HTTP History and Intercept

**Changed: check requests you saved with 0.1.1**

- `set_name` now prints its content. Wrap it in `remove_output` to print nothing
- `aes_encrypt` prints Base64, so remove the `base64` tag around it. CTR adds padding unless you write `NoPadding`
- `deflate_compress` adds a zlib header. Use `deflate_compress('raw')` for the old output
- `substring` takes a start and an end position, not a length
- `newline` prints LF. Use `newline(1,'CRLF')` for CRLF
- `length` counts bytes
- `css_escapes` prints the short form. Use `css_escapes6` for six digits
- `html_entities` and `html5_entities` encode everything except letters and digits
- `convert_base` takes a separator first. The form with two numbers still works
- `if_regex` and `if_not_regex` with two arguments now work as in Hackvertor
- `jwt_verify` prints `1` or `0`
- `utf7` encodes neighbouring characters together, which also fixes emoji
- Escapes use capital hex digits, `octal_escapes` has no leading zeros, and `dec2hex` prints at least two digits

## [0.1.1]

- The Sent tab is cleared when you switch projects, so requests never show up in another project
- Signed releases for the Caido store

## [0.1.0]

First version.

- Converts Hackvertor-style tags in requests from Replay, Automate and the proxy, for the hosts you enable
- Insert tag window with search and live preview, right-click menu and keyboard shortcut
- Tag highlighting and hover preview in Replay, plus a view of the whole converted request
- Convert, Setup, Variables and Sent tabs
