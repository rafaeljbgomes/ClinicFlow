// Fills an empty psychologist workspace with synthetic records through the BFF.
const { chromium, signIn, at } = require("./lib.cjs");
const day = (n) => at(n, "12:00").toISOString().slice(0, 10);
// Phone numbers come from the US 555-01xx range reserved for fiction. The app rejects the UK equivalent as unassigned.
const people = [
  ["Marta Ribeiro", "1991-04-12", "GRANTED", "ACTIVE", "Generalised anxiety affecting sleep and concentration at work."],
  ["Daniel Costa", "1986-09-03", "GRANTED", "ACTIVE", "Work-related stress after a change of role."],
  ["Helena Duarte", "1979-01-27", "GRANTED", "ACTIVE", "Adjusting to a recent separation."],
  ["Tomás Pires", "1998-06-18", "GRANTED", "ACTIVE", "Social anxiety and avoidance of group situations."],
  ["Clara Neves", "1994-11-08", "GRANTED", "ACTIVE", "Low mood and loss of routine since moving city."],
  ["Hugo Matos", "2001-02-21", "PENDING", null, null],
  ["Inês Carvalho", "1988-07-30", "GRANTED", "INTAKE", "First contact about recurring panic episodes."],
  ["Rui Fonseca", "1972-12-05", "GRANTED", "PAUSED", "Grief support, paused while travelling."],
];
(async () => {
  const browser = await chromium.launch();
  const page = await signIn(browser, "sofia.almeida");
  // Runs in the page because Node on Windows does not resolve *.localhost.
  const call = (method, path, data, headers = {}) => page.evaluate(async ([method, path, data, headers]) => {
    const csrf = document.cookie.match(/clinicflow_csrf=([^;]+)/)?.[1] ?? "";
    const r = await fetch(path, { method, headers: { "content-type": "application/json", "x-csrf-token": csrf, ...headers }, body: data && JSON.stringify(data) });
    if (!r.ok) throw new Error(`${method} ${path} ${r.status} ${(await r.text()).slice(0, 300)}`);
    return r.json();
  }, [method, path, data, headers]);
  const id = {}, kase = {};
  for (const [i, [name, birthDate, consentStatus]] of people.entries()) {
    const email = name.normalize("NFD").replace(/[^A-Za-z ]/g, "").toLowerCase().replace(" ", ".") + "@example.com";
    id[name] = (await call("POST", "/api/patients", { email, fullName: name, birthDate, phone: `+120255501${10 + i}`, contactPreference: ["EMAIL", "PHONE", "SMS"][i % 3], consentStatus })).id;
  }
  // The most recently opened case is selected by default, so Marta's is opened last.
  for (const [name, , , status, concern] of [...people].reverse()) {
    if (!status) continue;
    const c = await call("POST", "/api/clinical-cases", { patientId: id[name], presentingConcern: concern });
    kase[name] = c.id;
    if (c.status !== status) await call("PATCH", `/api/clinical-cases/${c.id}/status`, { status }, { "if-match": `"${c.version}"` });
  }
  await call("PUT", `/api/clinical-cases/${kase["Marta Ribeiro"]}/care-plan`, {
    therapeuticFocus: "Rebuild a steady sleep routine and reduce worry during the working day.", plannedFrequency: "Weekly", reviewDate: day(35),
    goals: [
      { description: "Keep a regular bedtime five nights a week", targetDate: day(14), status: "IN_PROGRESS", progressPercentage: 70 },
      { description: "Use a worry log instead of late-night planning", targetDate: day(28), status: "IN_PROGRESS", progressPercentage: 40 },
      { description: "Name early signs of anxiety at work", targetDate: day(-3), status: "ACHIEVED", progressPercentage: 100 },
    ] }, { "if-none-match": "*" });
  for (const [days, summary] of [[-21, "First full session. Mapped the sleep pattern and the situations that trigger worry at work."], [-14, "Introduced a worry log. Agreed on a fixed bedtime for the week."], [-7, "Bedtime kept on four nights. Practised spotting early signs of anxiety."]]) {
    const r = await call("POST", `/api/clinical-cases/${kase["Marta Ribeiro"]}/session-records`, { sessionDate: at(days, "10:30").toISOString(), modality: "ONLINE", durationMinutes: 50, attendanceStatus: "ATTENDED", summary });
    await call("POST", `/api/session-records/${r.id}/sign`, undefined, { "if-match": `"${r.version}"` });
  }
  for (const [name, d, t, type] of [["Marta Ribeiro", 0, "10:30", "ONLINE"], ["Daniel Costa", 0, "11:45", "IN_PERSON"], ["Helena Duarte", 0, "14:00", "IN_PERSON"], ["Inês Carvalho", 0, "16:30", "ONLINE"], ["Tomás Pires", 1, "09:30", "ONLINE"], ["Hugo Matos", 1, "11:00", "IN_PERSON"]])
    await call("POST", "/api/appointments", { patientId: id[name], scheduledAt: at(d, t).toISOString(), type });
  console.log("seeded", people.length, "patients"); await browser.close();
})().catch((e) => { console.error(e.message.slice(0, 500)); process.exit(1); });
