/** Named HTML entities that matter for payloads, plus common Latin-1 names. */
const TABLE =
  "Tab:9 NewLine:10 excl:33 quot:34 num:35 dollar:36 percnt:37 amp:38 apos:39 " +
  "lpar:40 rpar:41 ast:42 plus:43 comma:44 period:46 sol:47 colon:58 semi:59 " +
  "lt:60 equals:61 gt:62 quest:63 commat:64 lsqb:91 bsol:92 rsqb:93 Hat:94 " +
  "lowbar:95 grave:96 lcub:123 verbar:124 rcub:125 nbsp:160 iexcl:161 cent:162 " +
  "pound:163 curren:164 yen:165 brvbar:166 sect:167 uml:168 copy:169 ordf:170 " +
  "laquo:171 not:172 shy:173 reg:174 macr:175 deg:176 plusmn:177 sup2:178 " +
  "sup3:179 acute:180 micro:181 para:182 middot:183 cedil:184 sup1:185 ordm:186 " +
  "raquo:187 frac14:188 frac12:189 frac34:190 iquest:191 Agrave:192 Aacute:193 " +
  "Acirc:194 Atilde:195 Auml:196 Aring:197 AElig:198 Ccedil:199 Egrave:200 " +
  "Eacute:201 Ecirc:202 Euml:203 Igrave:204 Iacute:205 Icirc:206 Iuml:207 " +
  "ETH:208 Ntilde:209 Ograve:210 Oacute:211 Ocirc:212 Otilde:213 Ouml:214 " +
  "times:215 Oslash:216 Ugrave:217 Uacute:218 Ucirc:219 Uuml:220 Yacute:221 " +
  "THORN:222 szlig:223 agrave:224 aacute:225 acirc:226 atilde:227 auml:228 " +
  "aring:229 aelig:230 ccedil:231 egrave:232 eacute:233 ecirc:234 euml:235 " +
  "igrave:236 iacute:237 icirc:238 iuml:239 eth:240 ntilde:241 ograve:242 " +
  "oacute:243 ocirc:244 otilde:245 ouml:246 divide:247 oslash:248 ugrave:249 " +
  "uacute:250 ucirc:251 uuml:252 yacute:253 thorn:254 yuml:255 ndash:8211 " +
  "mdash:8212 lsquo:8216 rsquo:8217 ldquo:8220 rdquo:8221 bull:8226 " +
  "hellip:8230 euro:8364 trade:8482 " +
  // Second names. The last one wins when encoding.
  "lbrack:91 rbrack:93 lbrace:123 rbrace:125";

export const ENTITY_TO_CODE = new Map<string, number>();
export const CODE_TO_ENTITY = new Map<number, string>();
for (const item of TABLE.split(" ")) {
  const [name = "", code = "0"] = item.split(":");
  ENTITY_TO_CODE.set(name, Number(code));
  CODE_TO_ENTITY.set(Number(code), name);
}

export function decodeEntities(text: string): string {
  return text.replace(
    /&(?:#x([0-9a-f]{1,8});?|#(\d{1,8});?|([a-z][a-z0-9]*);)/gi,
    (whole, hexa?: string, dec?: string, name?: string) => {
      const code =
        hexa !== undefined
          ? parseInt(hexa, 16)
          : dec !== undefined
            ? Number(dec)
            : ENTITY_TO_CODE.get(name ?? "");
      return code === undefined || code > 0x10ffff
        ? whole
        : String.fromCodePoint(code);
    },
  );
}
