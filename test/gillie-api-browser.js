// Simulates a browser environment: window with Web Crypto, no node 'crypto' usage in the hash path
const expect = require("chai").expect;
const nodeCrypto = require("crypto");
const nock = require("nock");

const PUBLIC = "ddddd";
const PRIVATE = "12345";

describe("Test gillie in browser", function () {
  let GillieApi;
  let hadWindow;
  let oldWindow;

  before(function () {
    hadWindow = "window" in global;
    oldWindow = global.window;
    // In a browser window === globalThis
    global.window = global;
    if (!global.crypto || !global.crypto.subtle) {
      Object.defineProperty(global, "crypto", { value: nodeCrypto.webcrypto, configurable: true });
    }
    delete require.cache[require.resolve("../lib/index")];
    GillieApi = require("../lib/index").GillieApi;

    nock.cleanAll();
    nock("http://localhost")
      .persist()
      .get(/api/)
      .reply(200, function (url) {
        return { url: url };
      });
  });

  after(function () {
    nock.cleanAll();
    if (hadWindow) {
      global.window = oldWindow;
    } else {
      delete global.window;
    }
  });

  it("Detects browser environment", function () {
    const api = new GillieApi({ privateKey: PRIVATE, publicKey: PUBLIC, host: "http://localhost" });
    expect(api.isBrowser).to.equal(true);
  });

  it("Adds apikey only when there is no private key", async function () {
    const api = new GillieApi({ publicKey: PUBLIC, host: "http://localhost" });
    const params = await api.addParams({ a: "b" });
    expect(params).to.deep.equal({ a: "b", apikey: PUBLIC });
  });

  it("Creates SHA-256 apihash with Web Crypto", async function () {
    const api = new GillieApi({ privateKey: PRIVATE, publicKey: PUBLIC, host: "http://localhost" });
    const params = await api.addParams({});
    const expected = nodeCrypto
      .createHash("sha256")
      .update(PRIVATE + PUBLIC + params.apisalt)
      .digest("hex");
    expect(params.apikey).to.equal(PUBLIC);
    expect(params.apisalt).to.match(/^\d+$/);
    expect(params.apihash).to.have.lengthOf(64);
    expect(params.apihash).to.equal(expected);
  });

  it("Appends parameters to URLSearchParams", async function () {
    const api = new GillieApi({ privateKey: PRIVATE, publicKey: PUBLIC, host: "http://localhost" });
    const params = await api.addParams(new URLSearchParams({ a: "b" }));
    expect(params.get("a")).to.equal("b");
    expect(params.get("apikey")).to.equal(PUBLIC);
    expect(params.get("apisalt")).to.match(/^\d+$/);
    expect(params.get("apihash")).to.have.lengthOf(64);
  });

  it("Get sends hash parameters", async function () {
    const api = new GillieApi({ privateKey: PRIVATE, publicKey: PUBLIC, host: "http://localhost" });
    const resp = await api.get("/api/datapoints", { measurement: ["yy", "xx"] });
    expect(resp.url).to.contain("measurement=yy&measurement=xx");
    expect(resp.url).to.match(/apihash=[0-9a-f]{64}/);
    expect(resp.url).to.contain("apikey=" + PUBLIC);
  });
});
