import { describe, expect, it } from "vitest";

import { findTag } from "../src";
import { utf8Decode, utf8Encode } from "../src/bytes";

const run = (name: string, input: string) =>
  utf8Decode(findTag(name)!.run(utf8Encode(input), [], {} as never, 0));

// Fixtures F1–F6 from soap-contract.md, verbatim (shared with the TokenSwap fork).
const F1 = `<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body><getResult>42</getResult></soap:Body></soap:Envelope>`;
const F2 = `<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Header/><s:Body><ok>yes</ok></s:Body></s:Envelope>`;
const F4 = `<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><t:RequestSecurityTokenResponse xmlns:t="http://docs.oasis-open.org/ws-sx/ws-trust/200512"><t:RequestedSecurityToken><wsse:BinarySecurityToken xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">ABC.DEF</wsse:BinarySecurityToken></t:RequestedSecurityToken></t:RequestSecurityTokenResponse></s:Body></s:Envelope>`;
const F5 = `<s:Envelope xmlns:s="http://www.w3.org/2003/05/soap-envelope"><s:Body><s:Fault><faultcode>x</faultcode></s:Fault></s:Body></s:Envelope>`;
const F6 = `not xml`;

describe("d_soap", () => {
  it("extracts the Body inner XML from SOAP 1.1 (F1)", () => {
    expect(run("d_soap", F1)).toBe("<getResult>42</getResult>");
  });
  it("extracts from SOAP 1.2 past a Header (F2)", () => {
    expect(run("d_soap", F2)).toBe("<ok>yes</ok>");
  });
  it("returns the Body's full inner XML, incl. a WS-Trust RSTR (F4)", () => {
    expect(run("d_soap", F4)).toBe(
      `<t:RequestSecurityTokenResponse xmlns:t="http://docs.oasis-open.org/ws-sx/ws-trust/200512"><t:RequestedSecurityToken><wsse:BinarySecurityToken xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">ABC.DEF</wsse:BinarySecurityToken></t:RequestedSecurityToken></t:RequestSecurityTokenResponse>`,
    );
  });
  it("raises on a SOAP Fault (F5)", () => {
    expect(() => run("d_soap", F5)).toThrow(/Fault/);
  });
  it("raises on non-XML input (F6)", () => {
    expect(() => run("d_soap", F6)).toThrow(/SOAP envelope/);
  });
});

describe("soap", () => {
  it("wraps XML in a SOAP 1.2 envelope Body", () => {
    expect(run("soap", "<ok>yes</ok>")).toBe(
      `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><ok>yes</ok></soap:Body></soap:Envelope>`,
    );
  });
  it("round-trips soap -> d_soap", () => {
    expect(run("d_soap", run("soap", "<x>1</x>"))).toBe("<x>1</x>");
  });
});
