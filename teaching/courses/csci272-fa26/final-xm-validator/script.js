// CSCI 272 Fall 2026 final coding checker: Employee Payroll System (25 points).
// Static checks only. C++ cannot be compiled here, so criterion 9 relies on the
// output the student pastes and has to be confirmed by running the program.

// Hints restate the prompt without exposing the checks used to assign points.
// Set to false to show students only the total score, without the pass/fail checklist.
const SHOW_CHECKLIST = true;

const EXPECTED_OUTPUT = [
  "Name: Alex",
  "Salary: 3000",
  "Name: Jordan",
  "Salary: 4000",
  "Total Salary: 7000"
];

// ================================
// Source parsing helpers
// ================================

// Blanks comments without touching "//" inside string literals. Returns two strings
// of equal length: `code` keeps literals, `masked` blanks their contents so that
// braces or keywords inside quotes cannot confuse the structural checks.
function prepareSource(raw) {
  const tokens = /\/\/[^\n]*|\/\*[\s\S]*?(?:\*\/|$)|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g;
  const blank = text => text.replace(/[^\n]/g, " ");
  const isComment = t => t[0] === "/";
  return {
    code: raw.replace(tokens, t => (isComment(t) ? blank(t) : t)),
    masked: raw.replace(tokens, t =>
      isComment(t) ? blank(t) : t[0] + " ".repeat(t.length - 2) + t[0])
  };
}

// Index of the bracket closing the one at `open`, or -1.
function findClose(text, open) {
  const o = text[open];
  const c = { "(": ")", "{": "}" }[o];
  let depth = 0;
  for (let i = open; i < text.length; i++) {
    if (text[i] === o) depth++;
    else if (text[i] === c && --depth === 0) return i;
    else if (o === "(" && text[i] === ";") return -1;
  }
  return -1;
}

// End of a block. With a missing brace, stop at the next class or main() so that the
// rest of the program can still earn partial credit.
function blockEnd(text, open) {
  const close = findClose(text, open);
  const next = text.slice(open + 1)
    .search(/\b(?:class|struct)\s+\w+[^;{()]*\{|\bmain\s*\(/);
  const limit = next < 0 ? text.length : open + 1 + next;
  return close < 0 ? limit : Math.min(close, limit);
}

// Blanks everything nested in () or {} so only member-level declarations remain.
function topLevelOnly(text) {
  let braces = 0;
  let parens = 0;
  let out = "";
  for (const ch of text) {
    if (ch === "}") { braces = Math.max(0, braces - 1); parens = 0; }
    if (ch === ")") parens = Math.max(0, parens - 1);
    if (ch === ";" || ch === "{") parens = 0;
    out += braces || parens ? (ch === "\n" ? ch : " ") : ch;
    if (ch === "{") braces++;
    if (ch === "(") parens++;
  }
  return out;
}

function findClass(masked, name) {
  const m = new RegExp(`\\b(class|struct)\\s+${name}\\b([^{;()]*)\\{`).exec(masked);
  if (!m) return null;
  const start = m.index + m[0].length;
  const end = blockEnd(masked, start - 1);
  const top = topLevelOnly(masked.slice(start, end));
  const defaultAccess = m[1] === "class" ? "private" : "public";
  const labels = [...top.matchAll(/\b(public|private|protected)\s*:(?!:)/g)];
  return {
    name, start, end, top, defaultAccess,
    inherits: m[2],
    accessAt(i) {
      const before = labels.filter(l => l.index < i);
      return before.length ? before[before.length - 1][1] : defaultAccess;
    }
  };
}

// Finds the class a student meant as `name`: the exact name, then any
// capitalization, then `fallback`. Only an exact match earns the naming point.
function findClassLike(masked, name, fallback) {
  const exact = findClass(masked, name);
  if (exact) return exact;
  const declared = [...masked.matchAll(/\b(?:class|struct)\s+(\w+)[^{;()]*\{/g)].map(m => m[1]);
  const close = declared.find(d => d.toLowerCase() === name.toLowerCase()) || fallback(declared);
  return close ? findClass(masked, close) : null;
}

// Data members declared directly in a class: { type, name, index }.
function dataMembers(cls) {
  if (!cls) return [];
  const members = [];
  for (const m of cls.top.matchAll(/\b(string|double|float|int|long)\s+([^;(){}\n]*)(?=[;{\n])/g)) {
    m[2].split(",").forEach(part => {
      const name = /^[\s&*]*(\w+)/.exec(part);
      if (name) members.push({ type: m[1], name: name[1], index: m.index });
    });
  }
  return members;
}

// The member a student meant as `name`, with the same fallbacks as class names.
function findMember(cls, name, types) {
  const members = dataMembers(cls);
  return members.find(m => m.name === name) ||
    members.find(m => m.name.toLowerCase() === name.toLowerCase()) ||
    members.find(m => types.includes(m.type)) || null;
}

function splitTopLevel(text, separator) {
  const parts = [""];
  let depth = 0;
  for (const ch of text) {
    if (/[({[]/.test(ch)) depth++;
    if (/[)}\]]/.test(ch)) depth--;
    if (ch === separator && depth <= 0) parts.push("");
    else parts[parts.length - 1] += ch;
  }
  return parts.map(p => p.trim());
}

function splitParams(text) {
  return splitTopLevel(text, ",").filter(p => p && p !== "void").map(p => {
    const decl = p.split("=")[0].trim();
    const m = /^(.*?[\s&*])(\w+)$/.exec(decl);
    return m ? { type: m[1], name: m[2] } : { type: decl, name: "" };
  });
}

// Parses a function whose parameter list opens at `open`.
// `body` is null for a declaration without a definition.
function parseFunction(masked, open) {
  const close = findClose(masked, open);
  if (close < 0) return null;
  const fn = { params: splitParams(masked.slice(open + 1, close)), init: "", body: null, bodyStart: -1 };
  let i = close + 1;
  const skip = re => {
    const m = re.exec(masked.slice(i));
    if (m) i += m[0].length;
    return m;
  };
  skip(/^(?:\s|const\b|noexcept\b|override\b)+/);
  if (masked[i] === ":") {
    const initStart = ++i;
    while (skip(/^\s*[\w:]+\s*(?=[({])/)) {
      const end = findClose(masked, i);
      if (end < 0) break;
      i = end + 1;
      if (!skip(/^\s*,/)) break;
    }
    fn.init = masked.slice(initStart, i);
    skip(/^\s+/);
  }
  if (masked[i] === "{") {
    fn.bodyStart = i + 1;
    fn.body = masked.slice(i + 1, blockEnd(masked, i));
  }
  return fn;
}

// All functions matching `pattern` (a regex source) in a class, including
// definitions written outside the class as ClassName::function.
function classFunctions(masked, cls, pattern) {
  if (!cls) return [];
  const found = [];
  for (const m of cls.top.matchAll(new RegExp(`(^|[^~\\w:])(${pattern})\\s*\\(`, "g"))) {
    const fn = parseFunction(masked, cls.start + m.index + m[0].length - 1);
    if (!fn) continue;
    fn.name = m[2];
    fn.access = cls.accessAt(m.index);
    fn.returns = returnType(cls.top.slice(0, m.index + m[1].length));
    found.push(fn);
  }
  const outside = new RegExp(`\\b${cls.name}\\s*::\\s*(${pattern})\\s*\\(`, "g");
  for (const m of masked.matchAll(outside)) {
    const def = parseFunction(masked, m.index + m[0].length - 1);
    if (!def || def.body === null) continue;
    const decl = found.find(f => f.body === null && f.name.replace(/\s/g, "") === m[1].replace(/\s/g, "") &&
      f.params.length === def.params.length);
    if (decl) Object.assign(decl, { params: def.params, init: def.init, body: def.body, bodyStart: def.bodyStart });
  }
  return found;
}

// Text between the previous declaration and a function name.
function returnType(before) {
  return before.split(/[;{}]|\b(?:public|private|protected)\s*:/).pop().trim();
}

const isString = p => /\bstring\b/.test(p.type);
const isNumber = p => /\b(?:double|float|int|long)\b/.test(p.type);

const THIS = "(?:this\\s*->|\\(\\s*\\*\\s*this\\s*\\)\\s*\\.)\\s*";

// True when the body assigns a value based on `param` to the member `field`.
function assigns(body, field, param) {
  const rhs = `${field}\\s*=(?!=)[^;]*\\b${param}\\b`;
  // "name = name" only assigns the parameter to itself.
  return new RegExp(THIS + rhs).test(body) ||
    (param !== field && new RegExp(`(?:^|[^\\w.>])${rhs}`).test(body));
}

// True when a constructor stores `param` in `field`: initializer list, assignment, or setter.
function initializes(fn, field, param, methods) {
  if (!fn || fn.body === null || !param || !param.name) return false;
  if (new RegExp(`\\b${field}\\s*[({][^,]*\\b${param.name}\\b`).test(fn.init)) return true;
  if (assigns(fn.body, field, param.name)) return true;
  return methods.some(f => f !== fn && f.body !== null && f.params.length === 1 && f.params[0].name &&
    assigns(f.body, field, f.params[0].name) &&
    new RegExp(`\\b${f.name}\\s*\\(\\s*${param.name}\\s*\\)`).test(fn.body));
}

// Names of functions that simply return `field`.
function gettersOf(methods, field) {
  return methods
    .filter(f => f.body !== null && !f.params.length &&
      new RegExp(`^\\s*return\\s+\\(?\\s*(?:${THIS})?${field}\\s*\\)?\\s*;\\s*$`).test(f.body))
    .map(f => f.name);
}

// True when `fn` prints `field` with cout directly, through a getter, or by calling another
// member function that prints it, such as Person::display().
function prints(fn, field, methods, seen = []) {
  if (!fn || fn.body === null) return false;
  const value = `(?:${[`${field}\\b`, ...gettersOf(methods, field).map(g => `${g}\\s*\\(`)].join("|")})`;
  const direct = fn.body.split(";").some(s =>
    new RegExp(`\\bcout\\b[^;]*<<[^;]*\\b${value}`).test(s));
  if (direct) return true;
  return methods.some(f => f !== fn && !seen.includes(f) &&
    // A bare call to the same name is recursion; the base version needs Base::name().
    new RegExp(f.name === fn.name ? `::\\s*${f.name}\\s*\\(` : `\\b${f.name}\\s*\\(`).test(fn.body) &&
    prints(f, field, methods, [...seen, fn]));
}

// True when the value returned by operator+ is the sum of both salaries.
// Follows local variables, so "t = salary; t += other.salary; return t;" counts.
function returnsSum(fn, field, getters) {
  if (!fn || fn.body === null) return false;
  let body = fn.body
    .replace(/\bstatic_cast\s*<[^>]*>|\(\s*(?:double|float|int)\s*\)/g, "")
    .replace(new RegExp(THIS, "g"), "this.");
  getters.forEach(g => { body = body.replace(new RegExp(`\\b${g}\\s*\\(\\s*\\)`, "g"), field); });
  body = body
    .replace(/->/g, ".")
    .replace(/\s*\.\s*/g, ".")
    .replace(/\b(\w+)\s*\{([^{};]*)\}/g, "$1($2)");

  const values = new Map();
  const expand = text => text.replace(/[A-Za-z_][\w.]*/g, token => {
    if (values.has(token)) return values.get(token);
    // A returned object stands for the salary stored in it.
    return values.has(`${token}.${field}`) ? values.get(`${token}.${field}`) : token;
  });
  const owners = fn.params.length === 1 ? ["", fn.params[0].name] : fn.params.map(p => p.name);
  const isSum = text => {
    const flat = text.replace(/[\s()]/g, "").replace(/\bthis\./g, "");
    const term = owner => (owner ? `${owner}\\.` : "") + field;
    return [owners, [...owners].reverse()].some(([a, b]) =>
      new RegExp(`(?:^|[^\\w.*/+-])${term(a)}\\+${term(b)}(?![\\w.*/+-])`).test(flat));
  };

  for (const statement of body.split(/[;{}]/)) {
    const ret = /\breturn\b([\s\S]*)/.exec(statement);
    if (ret) {
      if (isSum(expand(ret[1]))) return true;
      continue;
    }
    for (const part of splitTopLevel(statement, ",")) {
      const set = /(?:^|[\s&*])([\w.]+)\s*(\+?)=(?!=)([\s\S]+)$/.exec(part);
      const ctor = !set && /^(?:const\s+)?(?:double|float|auto)\s+(\w+)\s*\(([\s\S]+)\)$/.exec(part);
      if (set) {
        const value = expand(set[3]);
        values.set(set[1], set[2] ? `${expand(set[1])}+${value}` : value);
      } else if (ctor) {
        values.set(ctor[1], expand(ctor[2]));
      }
    }
  }
  return false;
}

// Finds the employees built in main(). Handles variables, pointers, arrays, vectors,
// either argument order, and arguments stored in variables first.
// Each result has `ref`, a regex source matching the way main() refers to that object.
function findEmployees(mainCode, mainMasked, className) {
  const literals = new Map();
  for (const m of mainCode.matchAll(/\b(\w+)\s*(?:=|\(|\{)\s*("[^"\n]*"|\d+(?:\.\d*)?)\s*[)}]?\s*(?=[;,])/g)) {
    literals.set(m[1], m[2]);
  }
  const resolve = arg => {
    const value = arg.replace(/^(?:std\s*::\s*)?string\s*\(([\s\S]*)\)$/, "$1").trim();
    return literals.has(value) ? literals.get(value) : value;
  };

  const found = [];
  const perContainer = new Map();
  if (!new RegExp(`\\b${className}\\b`).test(mainMasked)) return found;
  for (let i = 0; i < mainMasked.length; i++) {
    if (!/[({]/.test(mainMasked[i])) continue;
    const close = findClose(mainMasked, i);
    if (close < 0) continue;
    const args = splitTopLevel(mainCode.slice(i + 1, close), ",").map(resolve);
    if (args.length !== 2) continue;
    const name = args.find(a => /^".*"$/.test(a));
    const salary = args.find(a => /^\d+(?:\.\d*)?$/.test(a));
    if (!name || !salary) continue;

    const statement = mainMasked.slice(mainMasked.lastIndexOf(";", i) + 1, i);
    const list = new RegExp(`\\b(\\w+)\\s*(?:\\[[^\\]]*\\]\\s*)?=?\\s*\\{`).exec(statement);
    const pushed = /\b(\w+)\s*\.\s*(?:push_back|emplace_back)\s*\(?/.exec(mainMasked.slice(mainMasked.lastIndexOf(";", i) + 1, i + 1));
    const isList = list && /\[|\bvector\b|\barray\b/.test(statement);
    const element = /\b(\w+)\s*\[\s*(\d+)\s*\]\s*=[^={]*$/.exec(statement);
    const container = pushed ? pushed[1] : isList ? list[1] : null;
    let ref = null;
    if (element) {
      ref = `\\b${element[1]}\\s*\\[\\s*${element[2]}\\s*\\]`;
    } else if (container) {
      const index = perContainer.get(container) || 0;
      perContainer.set(container, index + 1);
      ref = `\\b${container}\\s*(?:\\[\\s*${index}\\s*\\]|\\.\\s*at\\s*\\(\\s*${index}\\s*\\))`;
    } else {
      const before = statement
        .replace(new RegExp(`(?:\\bnew\\s+)?\\b${className}\\s*$`), m => (/=\s*(?:new\s+)?$/.test(statement.slice(0, -m.length)) || /^new/.test(m) ? "" : m))
        .replace(/=\s*$/, "");
      const variable = /\b(\w+)\s*$/.exec(before);
      if (variable && variable[1] !== className) ref = `\\b${variable[1]}\\b`;
    }
    found.push({
      name: name.slice(1, -1), salary: parseFloat(salary), ref,
      container: container || (element && element[1])
    });
  }
  return found;
}

// ================================
// Output comparison
// ================================

// Ignores blank lines, spacing, letter case, "$", ".00" and OnlineGDB's closing message.
function outputLines(text) {
  return text.split(/\r?\n/)
    .map(l => l.trim().replace(/\s+/g, " "))
    .filter(l => l && !/^\.*\s*Program finished with exit code/i.test(l) && !/^Press ENTER to exit/i.test(l));
}

const comparable = line => line.toLowerCase().replace(/[\s$]/g, "").replace(/(\d)\.0+$/, "$1");

function firstOutputMismatch(lines) {
  const first = EXPECTED_OUTPUT.findIndex((expected, i) =>
    lines[i] === undefined || comparable(lines[i]) !== comparable(expected));
  const index = first !== -1 ? first : EXPECTED_OUTPUT.length;
  return first !== -1 || lines.length > index
    ? { lineNumber: index + 1, expected: EXPECTED_OUTPUT[index], actual: lines[index] }
    : null;
}

// ================================
// Grading
// ================================

function gradeSubmission(source, rawOutput) {
  // Quotes copied through a word processor are read as normal quotes.
  const rawCode = source.replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, "'");
  const { code, masked } = prepareSource(rawCode);

  // Analyze what the student meant, so a naming slip costs the naming point only.
  const employee = findClassLike(masked, "Employee", declared =>
    declared.find(d => /:/.test(findClass(masked, d).inherits)));
  const baseName = employee && (/(\w+)\s*$/.exec(employee.inherits.split(":")[1] || "") || [])[1];
  const person = findClassLike(masked, "Person", declared =>
    declared.find(d => d === baseName) || declared.find(d => !employee || d !== employee.name));
  const personName = person ? person.name : "Person";
  const employeeName = employee ? employee.name : "Employee";

  const nameMember = findMember(person, "name", ["string"]);
  const salaryMember = findMember(employee, "salary", ["double", "float"]);
  const nameField = nameMember ? nameMember.name : "name";
  const salaryField = salaryMember ? salaryMember.name : "salary";

  const employeeMethods = classFunctions(masked, employee, "\\w+");
  const methods = [...employeeMethods, ...classFunctions(masked, person, "\\w+")];

  // A forgotten "public:" is a critical error in either class: a constructor or function
  // that is not public earns no credit, even where C++ would still compile it.
  const personCtor = classFunctions(masked, person, personName)
    .find(f => f.access === "public" && f.params.length === 1 && isString(f.params[0]));
  const employeeCtor = classFunctions(masked, employee, employeeName)
    .find(f => f.access === "public" && f.params.length === 2 && f.params.some(isString) && f.params.some(isNumber));
  const ctorName = employeeCtor && employeeCtor.params.find(isString);
  const ctorSalary = employeeCtor && employeeCtor.params.find(isNumber);
  const callsBase = !!employeeCtor && employeeCtor.body !== null && !!ctorName.name &&
    new RegExp(`\\b${personName}\\s*[({][^,]*\\b${ctorName.name}\\b`).test(employeeCtor.init);

  const displays = employeeMethods.filter(f => f.access === "public" && f.body !== null && f.params.length === 0);
  const display = displays.find(f => f.name === "display") ||
    displays.find(f => /display|print|show/i.test(f.name) && prints(f, salaryField, methods));
  const displayName = display ? display.name : "display";

  // operator+ may be a public member (one parameter) or a friend / free function (two).
  const operators = classFunctions(masked, employee, "operator\\s*\\+")
    .filter(f => f.params.length === 1 && f.access === "public");
  for (const m of masked.matchAll(/\boperator\s*\+\s*\(/g)) {
    const fn = parseFunction(masked, m.index + m[0].length - 1);
    if (!fn || fn.params.length !== 2) continue;
    fn.returns = returnType(masked.slice(0, m.index));
    operators.push(fn);
  }
  const plus = operators.find(f => f.body !== null &&
    f.params.every(p => new RegExp(`\\b${employeeName}\\b`).test(p.type)));

  const mainMatch = /\bmain\s*\(/.exec(masked);
  const mainFn = mainMatch && parseFunction(masked, mainMatch.index + mainMatch[0].length - 1);
  const mainMasked = mainFn && mainFn.body !== null ? mainFn.body : "";
  const mainCode = mainMasked ? code.substr(mainFn.bodyStart, mainMasked.length) : "";

  const employees = findEmployees(mainCode, mainMasked, employeeName);
  const alex = employees.find(e => e.name === "Alex" && e.salary === 3000);
  const jordan = employees.find(e => e.name === "Jordan" && e.salary === 4000);
  const loopsOver = e => !!e.container && new RegExp(
    `\\bfor\\s*\\([^{]*\\b${e.container}\\b[\\s\\S]*(?:\\.|->)\\s*${displayName}\\s*\\(`).test(mainMasked);
  const isDisplayed = e => !!e && !!e.ref && (loopsOver(e) ||
    new RegExp(`${e.ref}\\s*\\)?\\s*(?:\\.|->)\\s*${displayName}\\s*\\(\\s*\\)`).test(mainMasked));
  const added = (a, b) => !!a && !!b && !!a.ref && !!b.ref && new RegExp(
    `${a.ref}\\s*\\)?\\s*(?:\\+\\s*[(*\\s]*|(?:\\.|->)\\s*operator\\s*\\+\\s*\\(\\s*\\*?\\s*)${b.ref}(?!\\s*(?:\\.|->))`
  ).test(mainMasked);

  // Expected values typed into a string, or the total typed anywhere.
  const literals = code.match(/"(?:\\.|[^"\\\n])*"/g) || [];
  const hardcoded = literals.some(s => /[347]000/.test(s)) ||
    /\b7000(?:\.0*)?\b|\b[34]000(?:\.0*)?\s*\+\s*[34]000\b/.test(masked);

  const lines = outputLines(rawOutput);
  const compileError = /\berror\s*:|undefined reference/i.test(rawOutput);
  const ranProgram = !compileError && /Alex/.test(rawOutput) && /Jordan/.test(rawOutput);
  const outputPending = lines.length === 0;
  const outputMismatch = outputPending || compileError ? null : firstOutputMismatch(lines);

  const item = (label, points, passed) => ({ label, points, passed: !!passed });

  const criteria = [
    {
      title: "Person class with protected string name",
      hint: "Check where the name belongs, its type, and who should be able to access it.",
      items: [
        item("Defines a class named Person", 1, person && person.name === "Person"),
        item("string name is a protected member of Person", 1, nameMember && nameMember.name === "name" &&
          nameMember.type === "string" && person.accessAt(nameMember.index) === "protected")
      ]
    },
    {
      title: "Parameterized constructor for Person",
      hint: "Check that a Person starts with the name passed to its constructor.",
      items: [
        item("Person has a constructor that takes a string", 2, personCtor),
        item("Constructor initializes name", 1, personCtor && initializes(personCtor, nameField, personCtor.params[0], methods))
      ]
    },
    {
      title: "Employee class with public inheritance",
      hint: "Check the relationship between Employee and Person, including its access level.",
      items: [
        item("Defines a class named Employee", 1, employee && employee.name === "Employee"),
        item("Employee inherits from Person", 1, employee && baseName === personName),
        item("Inheritance is public", 1, employee && baseName && (
          /\bpublic\b/.test(employee.inherits) ||
          (employee.defaultAccess === "public" && !/\b(?:private|protected)\b/.test(employee.inherits))))
      ]
    },
    {
      title: "Private double salary member",
      hint: "Check that every employee stores a salary with the type and visibility specified in the prompt.",
      items: [
        item("Employee has a double salary member", 1, salaryMember && salaryMember.name === "salary" && salaryMember.type === "double"),
        item("salary is private", 1, salaryMember && employee.accessAt(salaryMember.index) === "private")
      ]
    },
    {
      title: "Employee constructor for name and salary",
      hint: "Check that a new employee starts with both the name and salary passed to its constructor.",
      items: [
        item("Employee has a public constructor that takes a name and a salary", 1, employeeCtor),
        item("Constructor initializes the inherited name", 1, callsBase || initializes(employeeCtor, nameField, ctorName, methods)),
        item("Constructor correctly initializes the base class", 1, callsBase),
        item("Constructor initializes salary", 1, initializes(employeeCtor, salaryField, ctorSalary, methods))
      ]
    },
    {
      title: "display() function",
      hint: "Check that main can call display() and that it prints both values stored by the employee.",
      items: [
        item("Employee has a public display() function", 1, display && display.name === "display"),
        item("display() prints the name", 1, prints(display, nameField, methods)),
        item("display() prints the salary", 1, prints(display, salaryField, methods))
      ]
    },
    {
      title: "Overloaded + operator",
      hint: "Check what adding two employees returns. The caller needs a double containing their combined salary.",
      items: [
        item("Overloads + for Employee objects", 1, plus),
        item("Operator returns a double", 1, plus && /\bdouble\s*$/.test(plus.returns)),
        item("Operator adds the two salaries and returns the result", 2, returnsSum(plus, salaryField, gettersOf(methods, salaryField)))
      ]
    },
    {
      title: "Create and use employees in main()",
      hint: "Check that you display both employees and use your overloaded operator to calculate the total.",
      items: [
        item('Creates Employee "Alex" with salary 3000', 0.5, alex),
        item('Creates Employee "Jordan" with salary 4000', 0.5, jordan),
        item("Calls display() on both employees", 0.5, isDisplayed(alex) && isDisplayed(jordan)),
        item("Uses the + operator on the two employees", 0.5, added(alex, jordan) || added(jordan, alex))
      ]
    },
    {
      title: "Successful compilation and expected output",
      hint: "Run your program and compare its output with the sample in the prompt.",
      pending: outputPending,
      items: [
        item("Program compiles and runs (based on the pasted output)", 1, ranProgram),
        item("Output matches the expected output and is not hardcoded", 1, ranProgram && !outputMismatch && !hardcoded)
      ]
    }
  ];

  let earned = 0;
  let total = 0;
  criteria.forEach(c => {
    c.points = c.items.reduce((sum, i) => sum + i.points, 0);
    c.earned = c.items.reduce((sum, i) => sum + (i.passed ? i.points : 0), 0);
    total += c.points;
    earned += c.earned;
  });

  const pendingPoints = criteria.reduce((sum, criterion) => sum + (criterion.pending ? criterion.points : 0), 0);
  return { criteria, earned, total, outputPending, pendingPoints, outputMismatch, compileError,
    style: describeStyle(rawCode, masked) };
}

function describeStyle(rawCode, masked) {
  const comments = (rawCode.match(/\/\/.*$|\/\*[\s\S]*?\*\//gm) || []).length;
  const lines = rawCode.split("\n").filter(l => l.trim()).length;
  const advanced = [
    [/\bstatic_cast\s*</, "static_cast"],
    [/\btemplate\s*</, "Templates"],
    [/\bfriend\b/, "friend"],
    [/\bnullptr\b/, "nullptr"],
    [/\bmove\s*\(/, "std::move"],
    [/\bexplicit\b/, "explicit"],
    [/\bnoexcept\b/, "noexcept"],
    [/\b(?:unique_ptr|shared_ptr)\b/, "Smart pointers"]
  ].filter(([re]) => re.test(masked)).map(([, label]) => label);
  return { density: lines ? Math.round((comments / lines) * 100) : 0, advanced };
}

// ================================
// Page rendering
// ================================

function addElement(parent, tag, text, className) {
  const el = document.createElement(tag);
  if (text) el.textContent = text;
  if (className) el.className = className;
  parent.appendChild(el);
  return el;
}

function showChecklist(results, criteria) {
  const list = addElement(results, "ol", "", "criteria-list");
  for (const criterion of criteria) {
    const row = addElement(list, "li", "", "criterion");
    const content = addElement(row, "div", "", "criterion-content");
    addElement(content, "strong", criterion.title);
    const [label, state] = criterion.pending ? ["Output pending", "pending"]
      : criterion.earned === criterion.points ? ["Met", "pass"]
      : criterion.earned > 0 ? ["Partly met", "pending"]
      : ["Missing", "fail"];
    const result = addElement(content, "div", "", "criterion-result");
    addElement(result, "span", `${criterion.pending ? "—" : criterion.earned} / ${criterion.points} pts`, "criterion-points");
    addElement(result, "span", label, `criterion-status ${state}`);
    if (!criterion.pending && criterion.earned < criterion.points) {
      addElement(row, "p", criterion.hint, "criterion-hint");
    }
  }
}

function showOutputMismatch(results, mismatch) {
  const comparison = addElement(results, "section", "", "output-comparison");
  addElement(comparison, "h3", `First output difference · Line ${mismatch.lineNumber}`);
  const grid = addElement(comparison, "dl", "", "comparison-grid");
  for (const [label, value, missing] of [
    ["Expected output", mismatch.expected, "No additional line expected"],
    ["Your output", mismatch.actual, "No line provided"]
  ]) {
    const column = addElement(grid, "div");
    addElement(column, "dt", label);
    const cell = addElement(column, "dd");
    addElement(cell, value === undefined ? "span" : "code", value ?? missing);
  }
}

function checkCode() {
  const results = document.getElementById("results");
  const code = document.getElementById("codeInput");
  const rawCode = code.value;
  results.textContent = "";
  results.classList.remove("hidden");
  document.getElementById("results-status").textContent = "";
  code.removeAttribute("aria-invalid");
  code.removeAttribute("aria-describedby");

  if (!rawCode.trim()) {
    const error = addElement(results, "p", "Paste your C++ code first.", "fail");
    error.id = "code-error";
    error.setAttribute("role", "alert");
    code.setAttribute("aria-invalid", "true");
    code.setAttribute("aria-describedby", error.id);
    code.focus();
    return;
  }

  const r = gradeSubmission(rawCode, document.getElementById("outputInput").value);

  const heading = addElement(results, "div", "", "results-heading");
  const title = addElement(heading, "h2", "Checklist Result");
  title.tabIndex = -1;
  const summary = addElement(heading, "div", "", "score-summary");
  const score = addElement(summary, "p", "", "score-value");
  const evaluated = r.total - r.pendingPoints;
  const percentage = r.pendingPoints ? "" : ` (${Math.round((r.earned / r.total) * 100)}%)`;
  addElement(score, "strong", `${r.pendingPoints ? "Code checklist" : "Checklist Score"}: ${r.earned} / ${evaluated}${percentage}`);
  if (r.pendingPoints) {
    addElement(summary, "p", `Output: ${r.pendingPoints} points pending`, "score-pending");
  }
  const stale = addElement(results, "p", "", "results-stale");
  stale.id = "results-stale";
  stale.hidden = true;
  if (SHOW_CHECKLIST && r.outputMismatch) showOutputMismatch(results, r.outputMismatch);
  if (SHOW_CHECKLIST && r.compileError) {
    addElement(results, "p", "The pasted output contains a compiler error.", "output-message");
  }

  if (SHOW_CHECKLIST) showChecklist(results, r.criteria);

  const reminder = addElement(results, "p", "", "score-reminder");
  addElement(reminder, "em",
    "Reminder: This checker does not compile C++ code. The score is an estimate. Your instructor determines the final grade by reviewing and running your program.");

  const style = addElement(results, "details", "", "notice");
  addElement(style, "summary", "Code Style Observations");
  addElement(style, "p", `Comment density: ${r.style.density}%`);
  addElement(style, "p", `Advanced syntax detected: ${r.style.advanced.join(", ") || "None"}`);
  addElement(style, "p", "These observations are informational only and are not used for grading.", "warning");

  document.getElementById("results-status").textContent = Array.from(summary.children, item => item.textContent).join(". ");
  title.focus({ preventScroll: true });
  title.scrollIntoView({ block: "start" });
}

if (typeof document !== "undefined") {
  const form = document.getElementById("checker-form");
  form.addEventListener("submit", event => {
    event.preventDefault();
    checkCode();
  });
  form.addEventListener("keydown", event => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      form.requestSubmit();
    }
  });
  form.addEventListener("input", () => {
    const stale = document.getElementById("results-stale");
    if (stale && stale.hidden) {
      stale.textContent = "Inputs changed. Run the checker again to update this score.";
      stale.hidden = false;
    }
  });
}

// Lets the grading logic be tested with Node; ignored by the browser.
if (typeof module !== "undefined") module.exports = { gradeSubmission };
