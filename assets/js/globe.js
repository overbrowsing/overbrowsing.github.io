/* ------------------- TOML ------------------- */

const TOML_SPACE = /[ \t]*/y;
const TOML_GAP = /(?:[ \t\r\n]+|#[^\n]*)*/y;
const TOML_COMMENT = /#[^\n]*/y;
const TOML_KEY = /[A-Za-z0-9_-]+/y;
const TOML_VALUE = /[^\s,\]}#]+/y;
const TOML_ESCAPES = { n: "\n", t: "\t", r: "\r", b: "\b", f: "\f" };

function parseTOML(src) {
  const root = {}, comments = {};
  let i = 0, path = [], table = root;

  const fail = what => {
    throw new SyntaxError(`TOML: expected ${what} on line ${src.slice(0, i).split("\n").length}`);
  };
  const eat = pattern => {
    pattern.lastIndex = i;
    const m = pattern.exec(src);
    if (m) i = pattern.lastIndex;
    return m?.[0];
  };
  const take = text => src.startsWith(text, i) && !!(i += text.length);
  const need = text => take(text) || fail(`"${text}"`);
  const quoted = () => src[i] === '"' || src[i] === "'";

  function string() {
    const quote = src[i], triple = quote.repeat(3), long = src.startsWith(triple, i), end = long ? triple : quote;
    let out = "";

    for (i += end.length; i < src.length; i++) {
      if (take(end)) return out;
      const c = src[i];
      if (c === "\n" && !long) break;
      if (c !== "\\" || quote === "'") {
        out += c;
        continue;
      }
      const code = src[++i], size = { u: 4, U: 8 }[code];
      if (size) {
        out += String.fromCodePoint(parseInt(src.slice(i + 1, i + 1 + size), 16));
        i += size;
      } else out += TOML_ESCAPES[code] ?? code;
    }

    return fail("a closing quote");
  }

  function keys() {
    const out = [];
    do {
      eat(TOML_SPACE);
      out.push(quoted() ? string() : eat(TOML_KEY) ?? fail("a key"));
      eat(TOML_SPACE);
    } while (take("."));
    return out;
  }

  function list(close, item) {
    for (eat(TOML_GAP); !take(close); eat(TOML_GAP)) {
      item();
      eat(TOML_GAP);
      if (!take(",") && src[i] !== close) fail(`"," or "${close}"`);
    }
  }

  function value() {
    eat(TOML_SPACE);
    if (quoted()) return string();
    if (take("[")) {
      const out = [];
      list("]", () => out.push(value()));
      return out;
    }
    if (take("{")) {
      const out = {};
      list("}", () => pair(out));
      return out;
    }

    const word = eat(TOML_VALUE) ?? fail("a value");
    if (word === "true" || word === "false") return word === "true";
    const number = Number(word.replace(/_/g, ""));
    return isNaN(number) ? word : number;
  }

  function pair(target) {
    const at = keys();
    need("=");
    for (const key of at.slice(0, -1)) target = target[key] ??= {};
    target[at.at(-1)] = value();
    return at;
  }

  function open(at, many) {
    let node = root;
    for (const [n, key] of at.entries()) {
      node[key] ??= many && n === at.length - 1 ? [] : {};
      node = node[key];
      if (!Array.isArray(node)) continue;
      if (many && n === at.length - 1) node.push({});
      node = node.at(-1);
    }
    return node;
  }

  for (eat(TOML_GAP); i < src.length; eat(TOML_GAP)) {
    if (take("[")) {
      const many = take("[");
      path = keys();
      need(many ? "]]" : "]");
      table = open(path, many);
      eat(TOML_SPACE);
      eat(TOML_COMMENT);
    } else {
      const at = pair(table);
      eat(TOML_SPACE);
      const note = eat(TOML_COMMENT)?.slice(1).trim();
      if (note) comments[[...path, ...at].join(".")] = note;
    }
    if (i < src.length && !/[\r\n]/.test(src[i])) fail("the end of the line");
  }

  return Object.defineProperty(root, "__comments", { value: comments });
}

/* ------------------- web-archive.txt ------------------- */

const REGISTRY_REPO = "overbrowsing/web-archive.txt";

const REGISTRY_HOME = "https://overbrowsing.com/web-archive.txt/registry";
const REGISTRY_HOME_FILES = `${REGISTRY_HOME}/files.json`;
const REGISTRY_CDN = `https://cdn.jsdelivr.net/gh/${REGISTRY_REPO}@main/registry`;
const REGISTRY_CDN_FILES = `https://data.jsdelivr.com/v1/packages/gh/${REGISTRY_REPO}@main?structure=flat`;
const REGISTRY_GITHUB = `https://raw.githubusercontent.com/${REGISTRY_REPO}/main/registry`;
const REGISTRY_GITHUB_FILES = `https://api.github.com/repos/${REGISTRY_REPO}/contents/registry?ref=main`;

const registryHome = { up: true };

async function archiveFiles(getJson) {
  for (const source of [REGISTRY_HOME_FILES, REGISTRY_CDN_FILES]) {
    try {
      const { files } = await getJson(source);
      const listed = files
        .map(({ name, hash }) => ({ id: /^\/registry\/([\w-]+)\/web-archive\.txt$/.exec(name)?.[1], hash }))
        .filter(({ id }) => id);
      if (listed.length) return listed;
    } catch {
      registryHome.up = false;
    }
  }

  const entries = await getJson(REGISTRY_GITHUB_FILES);
  return entries.filter(({ type }) => type === "dir").map(({ name }) => ({ id: name, hash: null }));
}

async function archiveText(id, getText, isCurrent = () => true) {
  for (const source of registryHome.up ? [REGISTRY_HOME, REGISTRY_CDN] : [REGISTRY_CDN]) {
    try {
      const text = await getText(`${source}/${id}/web-archive.txt`);
      if (await isCurrent(text)) return text;
    } catch (err) {
      if (source === REGISTRY_HOME) registryHome.up = false;
      else if (err.status === 404) throw err;
    }
  }
  return getText(`${REGISTRY_GITHUB}/${id}/web-archive.txt`);
}

const fileHash = async text => {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return btoa(String.fromCharCode(...new Uint8Array(hash)));
};

/* ------------------- Globe ------------------- */

const GLOBE = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADg/wEAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADA/v8/AOD//z8AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAD+///D/////5//AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPAH/j/+//////8PAAAAgB0AAHgAAAAAAH8AAAAAAAAAAAAAAAAAAAAAAAAAAOD//wP8//////8BAACAfx4AAAAAAAAAAP4AAAAAAAAAAAAAAAAAAAAAAAA4+I73//n///////8AAAAAfwAAAAAAAAAAAAAfAAAAAAAAAAAAAAAAAAAAAOAQACDwP4D///////8BAAAAPAQAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAAAAADzAgPP5H8D//////38AAAAAAAAAAAAA4AEAAAD+DwAAAAAAAAAAAAAAAAAAAIC/g7PfBwAA/v////8AAAAAAAAAAADgBwAAwP//PwAA4B8AAAAAAAAAAAAAAAAMAAB8AgAA+P////8AAAAAAAAAAABwAAAA/P//AwAAAAAAAAAAAAAAAAAAAP8Ahvc5OwAA8P///38AAAAAAAAAAAAcAADg////34cHAAcAAAAAAAAAAAAAgN9/xzf8RwAA4P///z8AAAAAAAAAAAAPAB7g//////8fgD8AAAAAAQAAAAAAAO//B3f8/wsA4P///z8AAAAAAAAAAAAPAG////////8f2f8HAAAAAAD4HwAAAAD4H/D4/38A4P///xMAAAAAAPAHAAAAgN//////////////DwAAAAD+///h/4//H+/Bg/8BwP7//w8AAAAAwP8fAAAAj9///////////////88/A+D///////8DB8TPB/4AAP///wAAAAAA8P//AwDjf77/////////////////DwD////////////vh/kPwP//BwAAAAAA/P//H/P//5//////////////////34H8////////////Afw/gP//AQAQAAAA/v8fH////+///////////////////vD///////////9fAPwYgP8PAOA/AAAA/+N/8P//////////////////////QID4///////////Pw/0DAP8HAMAfAACA//F//v////////////////////8/AAP4///////////BBPAHAP4HAAAAAADg//z///////////////////////9/AID///////////8AQ4ABAPwBAAAAAAD8P/7///////////////////////9fAMD//////////z8AwA8AAPgBAAAAAAD+H/7/////////////////////Of8BAID///z//////z8AwD8AAMABAAAAAAD+P/z///////////////////9/wH8AAAD8MwD//////x8AwH8MAAAAAAAAAAD+P2D///////////////////95cAAAAACAAwD8/////38AwP8eAAAAAAAAgAGcH/D//////////////////wEAOAAAAADADgDA/////38AgP8/AAAAAAAAwANAH/T//////////////////wAAfgAAAAAwAAAA//////8PgP8/AAAAAAAAwAFwD/7/////////////////PwAAfwAAAAAGAAAA//////8/wP//AAAAAAAAwAOwA/7/////////////////DwCAPwAAAIAAAAAA/v//////8///BwAAAAAAOAcgcP//////////////////HwAAHwAAAAAAAACA+P//////4///DwAAAAAAOA74/////////////////////wUADwAAAAAAAAAA8P//////4///DwAAAAAAGD///////////////////////wUAAwAAAAAAAAAA8P//////7///FwAAAAAAAB///////////////////////wUAAgAAAAAAAAAA0P//////////DAAAAAAAgOH//////////////////////w0AAAAAAAAAAAAAYP////////8xLAAAAAAAAPz//////////////////////wwAAAAAAAAAAAAAAP7//////38HfgAAAAAAgP///////////////////////wQAAAAAAAAAAAAAAP3///////8HUAAAAAAAAP7/////////////////////fwQAAAAAAAAAAAAAAP////////+XAAAAAAAAAPz///93/D/+////////////PwwAAAAAAAAAAAAAAP////////9/AAAAAAAAAPj//f9j/g/+////////////HwAAAAAAAAAAAAAAAP////////8MAAAAAAAAAPj/+P8B/Mf/////////////DwQAAAAAAAAAAAAAAP///////z8AAAAAAAAAcPzH8/8A8I//////////////Bx4AAAAAAAAAAAAAAP///////x8AAAAAAAAA+H+Aw/8AwA/+//////////9/AA8AAAAAAAAAAAAAAP///////x8AAAAAAAAA+D8Aj//w4R/8//////////8/AAAAAAAAAAAAAAAAAP///////wMAAAAAAAAA+B8wuE/+/z/+/////////98fAAMAAAAAAAAAAAAAAP///////wMAAAAAAAAA+A8wEMf//x/+/////////0cOAAMAAAAAAAAAAAAAAP7//////wEAAAAAAAAA+A8AAM7//x/8/////////wMOAAEAAAAAAAAAAAAAAP7//////wAAAAAAAAAA+AcABob//z/8/////////zccwAEAAAAAAAAAAAAAAPz//////wAAAAAAAAAAQOB/AAQ2/////////////x8c8AEAAAAAAAAAAAAAAPj//////wAAAAAAAAAAQPx/AAAA/////////////w8Y/gEAAAAAAAAAAAAAAPD/////fwAAAAAAAAAA4P8/AAAA/////////////w+EGwAAAAAAAAAAAAAAAMD/////HwAAAAAAAAAA8P9/AACA/////////////x/AAwAAAAAAAAAAAAAAAID/////DwAAAAAAAAAA+P//BwaA/////////////x/AAAAAAAAAAAAAAAAAAID9////BwAAAAAAAAAA/P//D3+E/////////////z9AAAAAAAAAAAAAAAAAAAD5////BwAAAAAAAAAA/P//f////////////////x8AAAAAAAAAAAAAAAAAAADy/x8GBgAAAAAAAAAA/P/////v/8///////////z8AAAAAAAAAAAAAAAAAAAD0/w8ABgAAAAAAAAAA/v////+//4///////////z8AAAAAAAAAAAAAAAAAAADu/wcADgAAAAAAAACA//////8f/x/+/////////x8AAAAAAAAAAAAAAAAAAACI/wcALAAAAAAAAADA//////8//z/g/////////w8AAAAAAAAAAAAAAAAAAACQ/wcACAAAAAAAAADg//////9//r+A/////////wcAAAAAAAAAAAAAAAAAAAAQ/wMAAAAAAAAAAADg//////9//n8cgP///////ycAAAAAAAAAAAAAAAAAAAAA/gMAAAAAAAAAAADw////////+P9/AP///////xEAAAAAAAAAAAAAAAAAAAAA/AMAHQAAAAAAAADw////////+P//APz/f///fxAAAAAAAAAAAAAAAAAAAAAA+AcAYAAAAAAAAAD4////////+f9/APz/B///BgAAAAAAAAAAAAAAAAAAAAAA/AccgAEAAAAAAADw////////8f9/AOD/B/5/AAAAAAAAAAAAAAAAAQAAAAAA+A8eADgAAAAAAADw////////4f8/AOD/Afw/BgAAAAAAAAAAAAAAAAAAAAAA8J8PAPwCAAAAAADw////////4/8fAOD/APw/AgAAAAAAAAAAAAAAAAAAAAAAgP8PAAAAAAAAAADw////////x/8HAOB/APx/ADAAAAAAAAAAAAAAAAAAAAAAAP4PAAAAAAAAAAD4////////h/8BAOA/APz/ADAAAAAAAAAAAAAAAAAAAAAAAID/AAAAAAAAAAD4////////j/8AAMAPAMD/ATAAAAAAAAAAAAAAAAAAAAAAAAD/AQAAAAAAAAD4////////nx8AAMAPAMD/ATAAAAAAAAAAAAAAAAAAAAAAAAD8AAAAAAAAAAD4////////vwcAAIAPAMD/AcAAAAAAAAAAAAAAAAAAAAAAAADgAQAAAAAAAAD4////////fwAAAIAPAMD8AQABAAAAAAAAAAAAAAAAAAAAAADAAAgAAAAAAADw////////f2AAAAAPAID4AUACAAAAAAAAAAAAAAAAAAAAAADAAe9TAAAAAADg/////////34AAAAPAEBwAAgAAAAAAAAAAAAAAAAAAAAAAAAAE+9/AAAAAADA/////////38AAAAXAEAgAAQCAAAAAAAAAAAAAAAAAAAAAAAAz///AAAAAACA/////////z8AAAASAMAAAIACAAAAAAAAAAAAAAAAAAAAAAAAyP//AQAAAACA/////////z8AAAAwAIAAAEAHAAAAAAAAAAAAAAAAAAAAAAAAgP//AwAAAAAA/v///////x8AAAAwAAADAAMBAAAAAAAAAAAAAAAAAAAAAAAAwP//fwAAAAAA/A/+/////x8AAAAAAAAHAAcAAAAAAAAAAAAAAAAAAAAAAAAAgP///wAAAAAAEAD8/////w8AAAAAADAGwAcAAAAAAAAAAAAAAAAAAAAAAAAAgP///wEAAAAAAADA/////wcAAAAAAGAG4AEAAAAAAAAAAAAAAAAAAAAAAAAA4P///wEAAAAAAADA/////wMAAAAAAMAM+AMAAAAAAAAAAAAAAAAAAAAAAAAA4P///wMAAAAAAADg/////wEAAAAAAIAL/gMQAAAAAAAAAAAAAAAAAAAAAAAA8P///wMAAAAAAADg////fwAAAAAAAIAH/vMQAAAAAAAAAAAAAAAAAAAAAAAA8P///wcAAAAAAADg////PwAAAAAAAAAP/gMAAQAAAAAAAAAAAAAAAAAAAAAA+P///38AAAAAAADg////PwAAAAAAAAAO/DmAAwAAAAAAAAAAAAAAAAAAAAAA+P///38BAAAAAADA////HwAAAAAAAAA+/DkA8gAAAAAAAAAAAAAAAAAAAAAA8P////8fAAAAAACA////DwAAAAAAAAA8wChE/gcAAAAAAAAAAAAAAAAAAAAA+P////8/AAAAAACA////BwAAAAAAAAA4AEAA8B8AAAAAAAAAAAAAAAAAAAAA+P//////AQAAAAAA////BwAAAAAAAAAwAEAAxD8NAAAAAAAAAAAAAAAAAAAA+P//////AQAAAAAA////BwAAAAAAAADAAQAAxP+AAAAAAAAAAAAAAAAAAAAA8P//////AQAAAAAA/v//BwAAAAAAAACAHwAAwH8ABAAAAAAAAAAAAAAAAAAA4P//////AQAAAAAA/v//BwAAAAAAAAAAQFYEAMcAAAAAAAAAAAAAAAAAAAAA4P//////AAAAAAAA/v//DwAAAAAAAAAAAAgBAIABMAAAAAAAAAAAAAAAAAAAwP//////AAAAAAAA/v//DwAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAgP////9/AAAAAAAA/P//DwAAAAAAAAAAAAAAAQQAAAAAAAAAAAAAAAAAAAAAgP////8/AAAAAAAA/v//HyAAAAAAAAAAAACAHwQAAAAAAAAAAAAAAAAAAAAAAP////8fAAAAAAAA/v//HyAAAAAAAAAAAADADwwAAAAAAAAAAAAAAAAAAAAAAP////8fAAAAAAAA////HzAAAAAAAAAAAADsDxwAAAAAAAAAAAAAAAAAAAAAAP7///8fAAAAAAAA////DzgAAAAAAAAAAAD/DxwAAAAAAAAAAAAAAAAAAAAAAPj///8fAAAAAAAA////Dz8AAAAAAAAAAAD/Pz4AAAiAAAAAAAAAAAAAAAAAAOD///8fAAAAAAAA////Ax8AAAAAAAAAAMD//z4AAABAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA////AB8AAAAAAAAAAMD//z8AAAAAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA/v9/AB8AAAAAAAAAAOD//38AAAAAAAAAAAAAAAAAAAAAAMD///8PAAAAAAAA/v9/AB8AAAAAAAAAAPz///8BAAEAAAAAAAAAAAAAAAAAAMD///8HAAAAAAAA/P9/gA8AAAAAAAAAgP////8BAAIAAAAAAAAAAAAAAAAAAMD///8DAAAAAAAA/P//gA8AAAAAAAAAwP////8DAAAAAAAAAAAAAAAAAAAAAMD//38AAAAAAAAA/P9/AA8AAAAAAAAAwP////8HAAAAAAAAAAAAAAAAAAAAAOD//x8AAAAAAAAA+P9/AAcAAAAAAAAA4P////8PAAAAAAAAAAAAAAAAAAAAAOD//w8AAAAAAAAA+P8fAAIAAAAAAAAAwP////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA+P8fAAAAAAAAAAAA4P////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA+P8fAAAAAAAAAAAAwP////8fAAAAAAAAAAAAAAAAAAAAAOD//wcAAAAAAAAA8P8PAAAAAAAAAAAAgP////8/AAAAAAAAAAAAAAAAAAAAAOD//wMAAAAAAAAA4P8HAAAAAAAAAAAAgP////8fAAAAAAAAAAAAAAAAAAAAAPD//wMAAAAAAAAA4P8HAAAAAAAAAAAAgP////8fAAAAAAAAAAAAAAAAAAAAAPD//wEAAAAAAAAAwP8DAAAAAAAAAAAAAP////8fAAAAAAAAAAAAAAAAAAAAAOD//wAAAAAAAAAAwP8BAAAAAAAAAAAAAP8D/P8PAAAAAAAAAAAAAAAAAAAAAPD/fwAAAAAAAAAAwH8AAAAAAAAAAAAAgP8A2P8HAAAAAAAAAAAAAAAAAAAAAPD/OwAAAAAAAAAAgAEAAAAAAAAAAAAAAAcA6P8HAAAAAAAAAAAAAAAAAAAAAPj/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAwP8DAAACAAAAAAAAAAAAAAAAAPj/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8DAAAEAAAAAAAAAAAAAAAAAPz/BwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8DAAAIAAAAAAAAAAAAAAAAAPj/AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAGgAAAA4AAAAAAAAAAAAAAAAAPg/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAcAAAAAAAAAAAAAAAAAPw/AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAYAAAAAAAAAAAAAAAAAPwHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAALAAAAAAAAAAAAAAAAAPwfAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAIADAAAAAAAAAAAAAAAAAPgHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAAMABAAAAAAAAAAAAAAAAAPwHAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAAAAP4BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAHgAAAAAAAAAAAAAAAAAAP4BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADAAAAAAAAAAAAAAAAAAAP4DAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8BAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAP8AAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAH4AAwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPwAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAPADAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAIAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAACAAAAAAAAAAAAAAAAAAAAAAAAAAOAAAAAAAAAAAAAAAAAIAfAAAAAAAeeADADwAAAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAAPD/AADA/////////z8AAAAAAAAAAAAAAAAAAAAAAAAHAAAAAAAAAAAAAAAAgP///wH4//////////8DAAAAAAAAAAAAAAAAAAAAADAfAAAAAAAAAAAAAADw8////wP+////////////AwAAAAAAAAAAAAAAAAAAAHA/AAAAAAAAAAA8//P//////+D/////////////HwAAAAAAAAAAAAAAAAAAAP5+AAAAAAAA5v////////////D//////////////38AAAAAAAAAAAAAAAAAAAB+AAAAAACA/////////////////////////////38AAAAAAAAAYAYA4ON/OPh/AAAAAADw/////////////////////////////x8AAAAAAADwv/EXgP////8fAAAAAADw/////////////////////////////wMAAAAAAPz///////////8HAAAAAAD+/////////////////////////////wAAAAAAAPz//////////z8AAAAAAP///////////////////////////////wAAAADA/////////////wEAAAAA8P///////////////////////////////wAAAACH////////////PwAAAPgA/////////////////////////////////wcAAAAcgP//////////fwAAAP4BwP//////////////////////////////HwAAAAAAAP7//////////wf8wD8AwP//////////////////////////////DwAAAAAA/v////////////8HAAD4////////////////////////////////HwAAAAAA+P//////////////4f///////////////////////////////////wAAAAAA/P///////////////////////////////////////////////////x8A3x8AAP7///////////////////////////////////////////////////8/////f///////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////////";
const COUNTRIES = {"AW":[12.5,-70.0],"AF":[34.5,69.2],"AO":[-8.8,13.2],"AI":[18.2,-63.1],"AX":[60.1,19.9],"AL":[41.3,19.8],"AD":[42.5,1.5],"AE":[24.5,54.4],"AR":[-34.6,-58.4],"AM":[40.2,44.5],"AS":[-14.3,-170.7],"AQ":[-90,0],"TF":[-49.3,70.2],"AG":[17.1,-61.8],"AU":[-35.3,149.1],"AT":[48.2,16.4],"AZ":[40.4,49.9],"BI":[-3.4,29.9],"BE":[50.9,4.3],"BJ":[6.5,2.6],"BF":[12.4,-1.5],"BD":[23.7,90.4],"BG":[42.7,23.3],"BH":[26.2,50.6],"BS":[25.1,-77.3],"BA":[43.8,18.4],"BL":[17.9,-62.8],"SH":[-15.9,-5.7],"BY":[53.9,27.6],"BZ":[17.3,-88.8],"BM":[32.3,-64.8],"BO":[-19.0,-65.3],"BQ":[12.2,-68.3],"BR":[-15.8,-47.9],"BB":[13.1,-59.6],"BN":[4.9,114.9],"BT":[27.5,89.6],"BV":[-54.4,3.4],"BW":[-24.7,25.9],"CF":[4.4,18.6],"CA":[45.4,-75.7],"CC":[-12.2,96.8],"CH":[46.9,7.4],"CL":[-33.5,-70.6],"CN":[39.9,116.4],"CI":[6.8,-5.3],"CM":[3.9,11.5],"CD":[-4.3,15.3],"CG":[-4.3,15.3],"CK":[-21.2,-159.8],"CO":[4.6,-74.1],"KM":[-11.7,43.3],"CV":[14.9,-23.5],"CR":[9.9,-84.1],"CU":[23.1,-82.4],"CW":[12.1,-68.9],"CX":[-10.4,105.7],"KY":[19.3,-81.4],"CY":[35.2,33.4],"CZ":[50.1,14.4],"DE":[52.5,13.4],"DJ":[11.6,43.1],"DM":[15.3,-61.4],"DK":[55.7,12.6],"DO":[18.5,-69.9],"DZ":[36.7,3.1],"EC":[-0.2,-78.5],"EG":[30.1,31.2],"ER":[15.3,38.9],"EH":[27.1,-13.2],"ES":[40.4,-3.7],"EE":[59.4,24.8],"ET":[9.0,38.7],"FI":[60.2,24.9],"FJ":[-18.1,178.4],"FK":[-51.7,-57.9],"FR":[48.9,2.3],"FO":[62.0,-6.8],"FM":[6.9,158.2],"GA":[0.4,9.5],"GB":[51.5,-0.1],"GE":[41.7,44.8],"GG":[49.5,-2.5],"GH":[5.6,-0.2],"GI":[36.1,-5.4],"GN":[9.5,-13.7],"GP":[16.0,-61.7],"GM":[13.5,-16.6],"GW":[11.9,-15.6],"GQ":[1.6,10.8],"GR":[38.0,23.7],"GD":[12.1,-61.8],"GL":[64.2,-51.7],"GT":[14.6,-90.5],"GF":[4.9,-52.3],"GU":[13.5,144.7],"GY":[6.8,-58.2],"HK":[22.3,114.2],"HM":[-53.1,72.5],"HN":[14.1,-87.2],"HR":[45.8,16.0],"HT":[18.5,-72.3],"HU":[47.5,19.0],"ID":[-6.2,106.8],"IM":[54.1,-4.5],"IN":[28.7,77.2],"IO":[-6,71.5],"IE":[53.3,-6.2],"IR":[35.7,51.4],"IQ":[33.3,44.4],"IS":[64.1,-21.9],"IL":[31.8,35.2],"IT":[41.9,12.5],"JM":[18.0,-76.8],"JE":[49.2,-2.1],"JO":[32.0,35.9],"JP":[35.7,139.7],"KZ":[51.2,71.4],"KE":[-1.3,36.8],"KG":[42.9,74.6],"KH":[11.6,104.9],"KI":[1.3,173.0],"KN":[17.3,-62.7],"KR":[37.6,127.0],"XK":[42.7,21.2],"KW":[29.4,48.0],"LA":[18.0,102.6],"LB":[33.9,35.5],"LR":[6.3,-10.8],"LY":[32.9,13.2],"LC":[14.0,-61.0],"LI":[47.1,9.5],"LK":[6.9,79.8],"LS":[-29.3,27.5],"LT":[54.7,25.3],"LU":[49.6,6.1],"LV":[56.9,24.1],"MO":[22.2,113.5],"MF":[18.1,-63.1],"MA":[34.0,-6.8],"MC":[43.7,7.4],"MD":[47.0,28.9],"MG":[-18.9,47.5],"MV":[4.2,73.5],"MX":[19.4,-99.1],"MH":[7.1,171.4],"MK":[42.0,21.4],"ML":[12.6,-8.0],"MT":[35.9,14.5],"MM":[19.7,96.1],"ME":[42.4,19.3],"MN":[47.9,106.9],"MP":[15.2,145.8],"MZ":[-26.0,32.6],"MR":[18.1,-16.0],"MS":[16.7,-62.2],"MQ":[14.6,-61.1],"MU":[-20.2,57.5],"MW":[-14.0,33.8],"MY":[3.1,101.7],"YT":[-12.8,45.2],"NA":[-22.6,17.1],"NC":[-22.3,166.4],"NE":[13.5,2.1],"NF":[-29.1,168.0],"NG":[9.1,7.5],"NI":[12.1,-86.3],"NU":[-19.1,-169.9],"NL":[52.4,4.9],"NO":[59.9,10.7],"NP":[27.7,85.3],"NR":[-0.6,166.9],"NZ":[-41.3,174.8],"OM":[23.6,58.4],"PK":[33.7,73.0],"PA":[9.0,-79.5],"PN":[-25.1,-130.1],"PE":[-12.0,-77.0],"PH":[14.6,121.0],"PW":[7.5,134.6],"PG":[-9.5,147.2],"PL":[52.2,21.0],"PR":[18.5,-66.1],"KP":[39.0,125.8],"PT":[38.7,-9.1],"PY":[-25.3,-57.6],"PS":[31.8,35.2],"PF":[-17.5,-149.6],"QA":[25.3,51.5],"RE":[-20.9,55.5],"RO":[44.4,26.1],"RU":[55.8,37.6],"RW":[-1.9,30.1],"SA":[24.7,46.7],"SD":[15.6,32.5],"SN":[14.7,-17.4],"SG":[1.3,103.9],"GS":[-54.3,-36.5],"SJ":[78.2,15.6],"SB":[-9.4,159.9],"SL":[8.5,-13.2],"SV":[13.7,-89.2],"SM":[43.9,12.4],"SO":[2.0,45.3],"PM":[46.8,-56.2],"RS":[44.8,20.5],"SS":[4.9,31.6],"ST":[0.3,6.7],"SR":[5.9,-55.2],"SK":[48.1,17.1],"SI":[46.1,14.5],"SE":[59.3,18.1],"SZ":[-26.3,31.1],"SX":[18.0,-63.0],"SC":[-4.6,55.5],"SY":[33.5,36.3],"TC":[21.5,-71.1],"TD":[12.1,15.0],"TG":[6.1,1.2],"TH":[13.8,100.5],"TJ":[38.5,68.8],"TK":[-9,-172],"TM":[38.0,58.4],"TL":[-8.6,125.6],"TO":[-21.1,-175.2],"TT":[10.7,-61.5],"TN":[36.8,10.2],"TR":[39.9,32.9],"TV":[-8.5,179.2],"TW":[25.1,121.5],"TZ":[-6.2,35.7],"UG":[0.3,32.6],"UA":[50.5,30.5],"UM":[19.3,166.6],"UY":[-34.9,-56.2],"US":[38.9,-77.0],"UZ":[41.3,69.2],"VA":[41.9,12.5],"VC":[13.2,-61.2],"VE":[10.5,-66.9],"VG":[18.4,-64.6],"VI":[18.3,-64.9],"VN":[21.0,105.8],"VU":[-17.7,168.3],"WF":[-13.3,-176.2],"WS":[-13.8,-171.8],"YE":[15.4,44.2],"ZA":[-25.7,28.2],"ZM":[-15.4,28.3],"ZW":[-17.8,31.1],"US-AL":[33.2,-87.5],"US-AK":[64.2,-152.5],"US-AZ":[34.3,-111.7],"US-AR":[34.9,-92.4],"US-CA":[37.8,-122.3],"US-CO":[39.0,-105.5],"US-CT":[41.6,-72.7],"US-DE":[39.2,-75.5],"US-DC":[38.9,-77.0],"US-FL":[28.6,-82.4],"US-GA":[32.7,-83.4],"US-HI":[20.8,-156.3],"US-ID":[44.4,-114.6],"US-IL":[40.0,-89.2],"US-IN":[39.77,-86.16],"US-IA":[42.1,-93.5],"US-KS":[38.5,-98.4],"US-KY":[38.04,-84.5],"US-LA":[31.1,-92.0],"US-ME":[45.4,-69.2],"US-MD":[39.0,-76.8],"US-MA":[42.4,-71.1],"US-MI":[44.3,-85.4],"US-MN":[44.98,-93.26],"US-MS":[32.7,-89.7],"US-MO":[38.4,-92.5],"US-MT":[46.6,-112.0],"US-NE":[41.5,-99.8],"US-NV":[39.3,-116.6],"US-NH":[43.7,-71.6],"US-NJ":[40.2,-74.8],"US-NM":[35.7,-105.9],"US-NY":[40.7,-74.0],"US-NC":[35.8,-78.6],"US-ND":[47.5,-100.5],"US-OH":[40.3,-82.8],"US-OK":[35.5,-97.5],"US-OR":[43.9,-120.6],"US-PA":[40.9,-77.8],"US-RI":[41.7,-71.5],"US-SC":[33.9,-80.9],"US-SD":[44.4,-100.2],"US-TN":[36.2,-86.8],"US-TX":[31.5,-99.3],"US-UT":[39.3,-111.7],"US-VT":[44.1,-72.7],"US-VA":[37.5,-78.8],"US-WA":[47.4,-120.5],"US-WV":[38.6,-80.6],"US-WI":[44.6,-89.9],"US-WY":[43.0,-107.5],"CA-AB":[55,-115],"CA-BC":[54,-125],"CA-MB":[55,-98],"CA-NB":[46.5,-66.5],"CA-NL":[53,-60],"CA-NS":[45,-63],"CA-NT":[64,-119],"CA-NU":[70,-90],"CA-ON":[45.4,-75.7],"CA-PE":[46.4,-63.2],"CA-QC":[45.5,-73.6],"CA-SK":[54,-106],"CA-YT":[64,-135],"DE-BW":[48.78,9.18],"DE-BY":[48.14,11.58],"DE-BE":[52.5,13.4],"DE-BB":[52.4,13.0],"DE-HB":[53.1,8.8],"DE-HH":[53.6,10.0],"DE-HE":[50.6,9.0],"DE-MV":[53.7,12.6],"DE-NI":[52.8,9.4],"DE-NW":[51.5,7.6],"DE-RP":[50.0,7.4],"DE-SL":[49.4,6.9],"DE-SN":[51.0,13.4],"DE-ST":[51.9,11.7],"DE-SH":[54.2,9.8],"DE-TH":[50.9,11.0],"GB-SCT":[55.95,-3.19],"GB-NIR":[54.6,-5.93],"GB-WLS":[52.3,-3.7],"GB-ENG":[52.8,-1.5],"ES-CT":[41.39,2.17],"AT-7":[47.27,11.39],"EU":[50.85,4.35]};

document.querySelectorAll("[data-repo]").forEach(map => {
  const { repo, dir } = map.dataset, stage = map.querySelector(".map__stage"), tip = map.querySelector(".map__tip");
  const KEY = "ob2:" + repo + "/" + dir, EDGE = `https://github.com/${repo}/blob/HEAD/${dir}/`;
  const store = {
    get: k => { try { return JSON.parse(localStorage.getItem(KEY + k)); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} }
  };
  const get = type => url => fetch(url, { cache: "no-cache", signal: AbortSignal.timeout(10000) }).then(r => { if (!r.ok) throw Object.assign(new Error(r.status), { status: r.status }); return r[type](); });
  const label = v => { const a = [].concat(v ?? []), en = a.find(x => x && x.en); return en ? en.en : a.find(x => typeof x === "string") || ""; };

  const listing = async () => {
    const hit = store.get(":dir");
    if (hit && Date.now() - hit.t < 6e5) return hit.v;
    try {
      const v = (await archiveFiles(get("json"))).map(f => [f.id, f.hash]);
      store.set(":dir", { t: Date.now(), v });
      return v;
    } catch { return hit ? hit.v : []; }
  };

  const pick = (id, t) => {
    const a = t.archive || {}, o = a.organisation || {};
    return { i: id, n: label(a.name), o: label(o.name), c: o.location || [] };
  };

  const load = async () => {
    const files = await listing();
    if (!files.length) return;
    const have = store.get(":files") || {}, next = {}, todo = [];
    files.forEach(([id, hash]) => {
      if (have[id]) next[id] = have[id];
      if (!have[id] || (hash && have[id].s !== hash)) todo.push([id, hash]);
    });
    await Promise.all(Array.from({ length: 12 }, async () => {
      while (todo.length) {
        const [id, hash] = todo.shift();
        try { next[id] = { s: hash, d: pick(id, parseTOML(await archiveText(id, get("text"), async text => !hash || await fileHash(text) === hash))) }; } catch {}
      }
    }));
    store.set(":files", next);
    plot(Object.values(next).map(f => f.d).sort((a, b) => a.i.localeCompare(b.i)));
  };

  const plot = async list => {
    const land = GLOBE, where = COUNTRIES;
    const bits = Uint8Array.from(atob(land), c => c.charCodeAt(0)), RAD = Math.PI / 180, RATIO = 2.5;
    const on = (lat, lon) => { const k = Math.floor(86 - lat) * 360 + Math.floor(lon + 180); return k >= 0 && k < 63360 && bits[k >> 3] >> (k & 7) & 1; };
    const dots = [], seen = {};
    for (let i = 0, n = 6500; i < n; i++) {
      const lat = Math.asin(1 - 2 * (i + .5) / n) / RAD, lon = (i * 137.50776) % 360 - 180;
      if (!on(lat, lon)) continue;
      const ja = Math.sin(i * 12.9898) * 43758.5453 % 1, jb = Math.sin(i * 78.233) * 24634.6345 % 1, la = lat + ja * 1.1, lo = lon + jb * 1.1 / Math.cos(lat * RAD);
      dots.push({ lat: la * RAD, lon: lo * RAD, fx: (lo + 180) / 360, fy: (86 - la) / 144 });
    }
    const pins = [];
    const open = (href, text) => { const a = document.createElement("a"); a.href = href; a.target = "_blank"; a.rel = "noopener"; a.textContent = text; return a; };
    const trig = p => { p.c = Math.cos(p.lat); p.s = Math.sin(p.lat); p.cl = Math.cos(p.lon); p.sl = Math.sin(p.lon); };
    dots.forEach(trig);
    list.forEach(a => {
      const code = a.c.filter(c => where[c]).sort((x, y) => y.includes("-") - x.includes("-"))[0], at = where[code];
      if (!at) return;
      const k = seen[code] = (seen[code] ?? -1) + 1, ang = k * 2.39996, r = k && 1.6 * Math.sqrt(k);
      const lat = at[0] + r * Math.sin(ang), lon = at[1] + r * Math.cos(ang) / Math.cos(at[0] * RAD);
      pins.push({ a, code, lat: lat * RAD, lon: lon * RAD, fx: (lon + 180) / 360, fy: (86 - lat) / 144 });
    });

    pins.forEach(trig);
    const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    canvas.setAttribute("role", "img"); canvas.setAttribute("aria-label", "Map of web archives");
    stage.prepend(canvas);
    if (!still) canvas.classList.add("pin");
    const names = document.createElement("ul"); names.className = "map__list";
    pins.forEach(p => {
      const li = document.createElement("li"), link = document.createElement("a");
      link.href = EDGE + p.a.i + "/web-archive.txt"; link.target = "_blank"; link.rel = "noopener"; link.textContent = p.a.n;
      li.append(link); names.append(li);
    });
    map.append(names);

    const tone = v => { const c = document.createElement("canvas").getContext("2d", { willReadFrequently: true }); c.fillStyle = getComputedStyle(map).getPropertyValue(v).trim(); c.fillRect(0, 0, 1, 1); return c.getImageData(0, 0, 1, 1).data; };
    const FG = tone("--fg"), ink = `rgb(${FG[0]},${FG[1]},${FG[2]})`;
    const bayer = (x, y) => { let v = 0; for (let i = 0; i < 3; i++) v += (((x >> i & 1 ^ y >> i & 1) << 1) | y >> i & 1) << 2 * (2 - i); return (v + .5) / 64; };
    const space = document.createElement("canvas"), spaceCtx = space.getContext("2d");
    space.setAttribute("aria-hidden", "true"); space.style.imageRendering = "pixelated"; space.style.opacity = 0;
    canvas.style.background = "none"; stage.prepend(space);
    let W, H, D, cell, shade = 0, tipW = 0, tipH = 0, stars = [], clock = 0, t = still ? 1 : 0, lam = -.35, phi = .22, vx = 0, vy = 0, held = false, grabbed = -1e9, spin = !still, started = still, last, frame;
    const ease = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

    const size = () => {
      const d = Math.min(devicePixelRatio || 1, 2), sw = stage.clientWidth, sh = stage.clientHeight;
      if (d === D && sw === W && sh === H) return false;
      D = d; W = sw; H = sh; tipW = 0;
      canvas.width = Math.round(W * D); canvas.height = Math.round(H * D);
      cell = innerWidth < 861 ? 2 : 3;
      const w = Math.ceil(W / cell), h = Math.ceil(H / cell), R = Math.min(W, H) * .48 / cell, img = spaceCtx.createImageData(w, h), px = new Uint32Array(img.data.buffer), on = (255 << 24 | FG[2] << 16 | FG[1] << 8 | FG[0]) >>> 0;
      space.width = w; space.height = h;
      for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i++) {
        const d = Math.hypot(x - w / 2, (y - h / 2) * 1.6) / R;
        if (d <= 1.6) continue;
        const n = (Math.sin(x * .05 + y * .021) + Math.sin(y * .07 - x * .013 + 1.7) + Math.sin((x + y) * .033 + Math.sin(x * .02) * 2)) / 6 + .5;
        const edge = Math.min(1, (d - 1.6) / 1.7);
        px[i] = n * n * edge * .42 > bayer(x, y) ? on : 0;
      }
      spaceCtx.putImageData(img, 0, 0);
      stars = [];
      for (let i = 0; i < 220; i++) {
        const h = k => Math.abs(Math.sin((i + 1) * k) * 43758.5453 % 1);
        stars.push({ u: 1.4 + h(12.9898) * 2, th: h(78.233) * 6.2832, tilt: .22 + h(39.346) * .3, ph: h(11.135) * 40 });
      }
      return true;
    };

    const LEVELS = 9, bins = Array.from({ length: LEVELS + 1 }, () => new Float32Array(dots.length * 2)), cnt = new Uint32Array(LEVELS + 1);
    const draw = () => {
      const e = ease(t), mw = Math.min(innerWidth < 861 ? W * 2 : W, H * RATIO), mh = mw / RATIO, R = Math.min(W, H) * .48, ox = (W - mw) / 2, oy = (H - mh) / 2;
      const cl = Math.cos(lam), sl = Math.sin(lam), cp = Math.cos(phi), sp = Math.sin(phi);
      const snap = v => v + (Math.round(v / cell) * cell - v) * (1 - e);
      const place = p => {
        const cd = p.cl * cl + p.sl * sl, sd = p.sl * cl - p.cl * sl, z = sp * p.s + cp * p.c * cd, fx = ox + p.fx * mw, fy = oy + p.fy * mh;
        p.z = z; p.sx = snap(fx + (W / 2 + R * p.c * sd - fx) * e); p.sy = snap(fy + (H / 2 - R * (cp * p.s - sp * p.c * cd) - fy) * e);
      };
      ctx.setTransform(D, 0, 0, D, 0, 0); ctx.clearRect(0, 0, W, H);
      if (e !== shade) space.style.opacity = shade = e;
      ctx.fillStyle = ink;
      if (e > 0) {
        const ring = new Path2D(), cx = W / 2, cy = H / 2;
        stars.forEach(s => {
          const a = s.u * R, th = s.th + clock * 7e-5 / s.u, sn = Math.sin(th);
          const x = Math.floor((cx + a * Math.cos(th)) / cell) * cell, y = Math.floor((cy + a * sn * s.tilt) / cell) * cell;
          if (x < 0 || y < 0 || x > W || y > H || Math.sin(clock * .0012 + s.ph) < -.3 || (x - cx) ** 2 + (y - cy) ** 2 < R * R * 1.7) return;
          ring.rect(x, y, cell, cell);
        });
        ctx.globalAlpha = e; ctx.fill(ring);
      }
      cnt.fill(0);
      for (let i = 0; i < dots.length; i++) {
        const p = dots[i];
        place(p);
        const l = Math.round((p.z > 0 ? (1 - .6 * e) * (1 - (1 - p.z) * .55 * e) : 1 - .88 * e) * (p.lat < -1.0123 ? e : 1) * LEVELS), b = bins[l], n = cnt[l]++ * 2;
        b[n] = p.sx; b[n + 1] = p.sy;
      }
      for (let l = 1; l <= LEVELS; l++) {
        const b = bins[l], n = cnt[l] * 2;
        if (!n) continue;
        ctx.globalAlpha = l / LEVELS; ctx.beginPath();
        for (let i = 0; i < n; i += 2) ctx.rect(b[i], b[i + 1], cell, cell);
        ctx.fill();
      }
      const front = new Path2D(), back = new Path2D();
      pins.forEach(p => { place(p); (p.z > 0 ? front : back).rect(p.sx, p.sy, cell, cell); });
      ctx.globalAlpha = 1 - .9 * e; ctx.fill(back); ctx.globalAlpha = 1; ctx.fill(front);
    };

    const step = now => {
      const idle = t === 1 && !held && Math.abs(vx) < .002 && Math.abs(vy) < 1e-4;
      if (idle && last && now - last < 30) { frame = requestAnimationFrame(step); return; }
      const dt = Math.min(now - (last || now), 50); last = now; clock = now;
      if (started && t < 1) t = Math.min(1, t + dt / 1700);
      if (t === 1 && !held) {
        lam += vx; phi = Math.max(-1.2, Math.min(1.2, phi + vy)); vx *= .94; vy *= .94;
        if (spin && !hover && Math.abs(vx) < .002 && now - grabbed > 1500) { lam += dt * 1.2e-4; phi += (.22 - phi) * (1 - Math.exp(-dt / 500)); }
      }
      draw();
      if (track) follow();
      frame = visible && (t < 1 && started || t === 1 && (spin || Math.abs(vx) > 1e-4 || Math.abs(vy) > 1e-4)) ? requestAnimationFrame(step) : (last = 0, null);
    };
    const wake = () => { if (!frame) frame = requestAnimationFrame(step); };

    /* ------------------- Card ------------------- */

    let visible = false, hover = false, key, track, featured, tick, rest, life, plan, timer, nth = 0, lastCode, poked = 0, near = 0, over = null;
    const group = at => {
      const hit = pins.filter(p => p.z > .05 || t < 1).map(p => [Math.hypot(p.sx - at[0], p.sy - at[1]), p]).filter(q => q[0] < 16).sort((x, y) => x[0] - y[0]);
      return hit.length && hit.filter(q => q[0] < hit[0][0] + 7).slice(0, 3).map(q => q[1]);
    };
    const anchor = (p, fresh) => {
      if (fresh || !tipW) { tipW = tip.offsetWidth; tipH = tip.offsetHeight; }
      const w = tipW, h = tipH, m = 12, fits = (v, size, max, was) => was ? v - size - 22 >= m || v + m + size > max - m : v + m + size <= max - m || v - size - 22 < m;
      const flip = fresh ? p.sx > W * .55 : !fits(p.sx, w, W, tip.classList.contains("flip")) ? !tip.classList.contains("flip") : tip.classList.contains("flip");
      const up = fresh ? p.sy > H * .52 : !fits(p.sy, h, H, tip.classList.contains("up")) ? !tip.classList.contains("up") : tip.classList.contains("up");
      tip.classList.toggle("flip", flip); tip.classList.toggle("up", up);
      const x = p.sx + m - (flip ? w + 22 : 0), y = p.sy + m - (up ? h + 22 : 0);
      tip.style.left = p.sx + Math.max(m - x, Math.min(0, W - m - x - w)) + "px";
      tip.style.top = p.sy + Math.max(m - y, Math.min(0, H - m - y - h)) + "px";
    };
    const render = g => {
      if (g.length === 1) {
        const [{ a }] = g, head = document.createElement("strong"), sub = document.createElement("span");
        head.append(open(EDGE + a.i + "/web-archive.txt", a.n)); sub.textContent = a.o;
        return tip.replaceChildren(head, sub);
      }
      tip.replaceChildren(...g.map((q, i) => {
        const row = open(EDGE + q.a.i + "/web-archive.txt", ""), n = document.createElement("span"), o = document.createElement("span");
        n.textContent = q.a.n; o.textContent = q.a.o; row.className = "map__row"; row.style.setProperty("--i", i); row.append(n, o);
        return row;
      }));
    };
    const show = g => {
      clearTimeout(tick); clearTimeout(rest); tick = rest = 0; tip.classList.remove("out");
      const k = g.map(q => q.a.i).join();
      if (!tip.hidden && k === key) return;
      key = k; near = 48; render(g);
      tip.style.animation = "none"; tip.hidden = false; void tip.offsetWidth; tip.style.animation = "";
      anchor(g[0], true);
    };
    const schedule = ms => { clearTimeout(plan); if (!still) plan = setTimeout(go, ms); };
    const close = () => {
      schedule(featured ? 9000 + Math.random() * 7000 : 6000);
      clearTimeout(tick); clearTimeout(life); tick = 0; featured = track = null; hover = false;
      if (tip.hidden || tip.classList.contains("out")) return;
      tip.classList.add("out");
      rest = setTimeout(() => { tip.classList.remove("out"); tip.hidden = true; key = undefined; }, 300);
    };
    const later = () => { if (!tick) tick = setTimeout(() => { tick = 0; const g = over && group(over); if (g) take(g); else close(); }, 400); };
    const reach = e => { const r = tip.getBoundingClientRect(); return Math.hypot(Math.max(r.left - e.clientX, 0, e.clientX - r.right), Math.max(r.top - e.clientY, 0, e.clientY - r.bottom)); };
    // Moving towards the open card keeps it, even across other pins
    const heading = e => {
      if (tip.hidden || tip.classList.contains("out")) return false;
      const d = reach(e);
      if (d > near + 2) return false;
      near = Math.min(near, d); return true;
    };
    const keep = () => { clearTimeout(tick); clearTimeout(plan); clearTimeout(life); tick = 0; featured = null; hover = true; };
    const take = g => { clearTimeout(plan); clearTimeout(life); featured = null; hover = true; show(g); track = g[0]; };
    const follow = () => { if (t === 1 && track.z <= (hover ? .05 : .3)) close(); else anchor(track); };

    /* ------------------- Tour ------------------- */

    const order = pins.map((p, i) => [Math.abs(Math.sin(i * 91.7) * 1e4 % 1), p]).sort((a, b) => a[0] - b[0]).map(q => q[1]);
    const go = () => {
      if (!visible || document.hidden || t < 1 || held || hover || !tip.hidden || performance.now() - poked < 3000) return schedule(1500);
      let p;
      for (let i = 0; i < order.length && !p; i++) { const q = order[nth++ % order.length]; if (q.z > .7 && q.code !== lastCode) p = q; }
      if (!p) return schedule(1500);
      lastCode = p.code; featured = track = p; show([p]); life = setTimeout(close, 4600); wake();
    };
    schedule(4500);

    /* ------------------- Pointer ------------------- */

    const at = e => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
    let grip, moved;
    canvas.addEventListener("pointerdown", e => {
      if (!started) { started = true; canvas.classList.remove("pin"); wake(); return; }
      close(); held = true; grabbed = performance.now(); moved = 0; grip = at(e); vx = vy = 0;
      canvas.setPointerCapture(e.pointerId); canvas.classList.add("grab"); wake();
    });
    canvas.addEventListener("pointermove", e => {
      const here = at(e);
      if (held) {
        const R = Math.min(W, H) * .48, dx = here[0] - grip[0], dy = here[1] - grip[1];
        moved += Math.abs(dx) + Math.abs(dy); grip = here; grabbed = performance.now();
        if (t === 1) { vx = -dx / R; vy = dy / R; lam += vx; phi = Math.max(-1.2, Math.min(1.2, phi + vy)); wake(); }
        return;
      }
      poked = performance.now(); over = here;
      const g = group(here);
      canvas.classList.toggle("pin", !!g);
      if (heading(e)) { keep(); later(); }
      else if (g) { const was = key; take(g); if (key !== was) near = reach(e); }
      else if (!tip.hidden && !featured) later();
    });
    const release = e => {
      held = false; grabbed = performance.now(); canvas.classList.remove("grab");
      if (e.pointerType !== "mouse" && moved < 6) { const g = group(at(e)); if (g) take(g); else close(); }
      wake();
    };
    canvas.addEventListener("pointerup", release);
    canvas.addEventListener("pointercancel", release);
    canvas.addEventListener("pointerleave", () => { over = null; if (!held && !featured) later(); });
    tip.addEventListener("pointerenter", () => { keep(); track = over = null; poked = performance.now(); });
    tip.addEventListener("pointerleave", later);

    new ResizeObserver(() => { if (size()) draw(); }).observe(stage);
    size(); draw();
    new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
      if (visible) { if (!started) timer = timer || setTimeout(() => { started = true; canvas.classList.remove("pin"); wake(); }, 800); wake(); }
    }, { threshold: .4 }).observe(stage);
  };

  new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); load(); } }, { rootMargin: "400px" }).observe(map);
});