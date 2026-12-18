// Stammtischprotokoll – the automatic report of a Wirtshaus der Maschinen lab run.
// Data: data.json written by `npm run lab -- protocol`. Only fonts that ship with Typst, no packages.

#let d = json("data.json")

// ---------- Palette and type ----------
#let ink = rgb("#191919")
#let ink2 = rgb("#666666")
#let rule-c = rgb("#d9d4c7")
#let paper-tint = rgb("#f7f3ea")
#let accent = rgb("#8a3b12")
#let series = (rgb("#257de0"), rgb("#f47230"), rgb("#00b894"))
#let suit-c = (E: rgb("#7a5230"), G: rgb("#2f7d32"), H: rgb("#c62828"), S: rgb("#c88a00"))

#let fmt(x, digits: 1) = if x == none { "–" } else {
  let r = calc.round(x, digits: digits)
  let s = str(calc.abs(r))
  if digits > 0 {
    let parts = s.split(".")
    let frac = if parts.len() > 1 { parts.at(1) } else { "" }
    s = parts.at(0) + "." + frac + "0" * (digits - frac.len())
  }
  if r < 0 { "−" + s } else { s }
}
#let signed(x, digits: 1) = if x == none { "–" } else if x > 0 { "+" + fmt(x, digits: digits) } else { fmt(x, digits: digits) }
#let pct(x) = if x == none { "–" } else { fmt(100 * x, digits: 1) + " %" }
#let ci(i, digits: 1) = if i == none or i.n == 0 { "–" } else [#signed(i.mean, digits: digits) #text(fill: ink2, size: 0.85em)[[#fmt(i.lo, digits: digits), #fmt(i.hi, digits: digits)]]]

#set document(title: "Stammtischprotokoll " + d.number, author: "Wirtshaus der Maschinen")
#set text(font: "Libertinus Serif", size: 10.5pt, fill: ink, lang: "en")
#set par(justify: true, leading: 0.62em, spacing: 1.05em)
#set page(
  paper: "a4",
  margin: (x: 2.3cm, top: 2.6cm, bottom: 2.3cm),
  header: context if counter(page).get().first() > 1 {
    set text(size: 8.5pt, fill: ink2)
    smallcaps[Stammtischprotokoll #d.number]
    h(1fr)
    smallcaps[Wirtshaus der Maschinen]
    v(-0.55em)
    line(length: 100%, stroke: 0.4pt + rule-c)
  },
  footer: context {
    set text(size: 8.5pt, fill: ink2)
    h(1fr)
    counter(page).display("1")
    h(1fr)
  },
)
#set heading(numbering: "1.1")
#show heading.where(level: 1): it => {
  v(1.1em)
  set text(size: 12.5pt, weight: "bold")
  block(below: 0.7em)[#if it.numbering != none [#counter(heading).display() #h(0.45em)]#it.body]
}
#show heading.where(level: 2): it => {
  v(0.5em)
  set text(size: 10.5pt, weight: "bold", style: "italic")
  block(below: 0.5em, it.body)
}
#show figure.caption: it => {
  set text(size: 9pt)
  set par(justify: false)
  [#text(weight: "bold")[#it.supplement #context it.counter.display(it.numbering).] #it.body]
}
#set figure(gap: 0.8em)
#show figure: set block(above: 1.4em, below: 1.4em)

#let generated(body) = block(
  inset: (left: 0.8em),
  stroke: (left: 1.5pt + rule-c),
  body,
)
#let tag(t) = box(inset: (x: 0.35em, y: 0.15em), radius: 2pt, fill: paper-tint, text(size: 7.5pt, fill: ink2, smallcaps(t)))

// ---------- Charts ----------
#let row-h = 0.72cm
#let label-w = 4.1cm
#let value-w = 3.3cm
#let plot-w = 16.4cm - label-w - value-w

// A dot with its 95 % interval per row, on one shared axis. rows: (label, mean, lo, hi, slot, hollow)
#let forest(rows, lo, hi, ticks, zero: 0, unit: "", digits: 1, signed-values: true) = {
  let x(v) = (calc.min(calc.max(v, lo), hi) - lo) / (hi - lo) * plot-w
  let cell(r) = box(width: plot-w, height: row-h, {
    for t in ticks { place(dx: x(t), line(start: (0pt, 0pt), end: (0pt, row-h), stroke: 0.3pt + rule-c)) }
    if zero != none { place(dx: x(zero), line(start: (0pt, 0pt), end: (0pt, row-h), stroke: (paint: ink2, thickness: 0.6pt, dash: "dashed"))) }
    if r.mean != none {
      let c = series.at(r.slot)
      if r.lo != none {
        place(dx: x(r.lo), dy: row-h / 2, line(start: (0pt, 0pt), end: (x(r.hi) - x(r.lo), 0pt), stroke: 1.4pt + c))
      }
      let dot = 7pt
      place(dx: x(r.mean) - dot / 2, dy: row-h / 2 - dot / 2, circle(
        radius: dot / 2,
        fill: if r.hollow { white } else { c },
        stroke: if r.hollow { 1.4pt + c } else { 1.2pt + white },
      ))
    }
  })
  let axis = box(width: plot-w, height: 0.5cm, {
    for t in ticks {
      place(dx: x(t) - 1cm, dy: 0.1cm, box(width: 2cm, align(center, text(size: 7.5pt, fill: ink2, fmt(t, digits: if t == calc.round(t) { 0 } else { 1 })))))
    }
  })
  grid(
    columns: (label-w, plot-w, value-w),
    row-gutter: 0pt,
    ..rows.map(r => (
      box(height: row-h, align(left + horizon, text(size: 9pt, r.label))),
      cell(r),
      box(height: row-h, inset: (left: 0.4em), align(left + horizon, text(size: 8.5pt, if r.mean == none { "–" } else if signed-values { ci((mean: r.mean, lo: r.lo, hi: r.hi, n: 1), digits: digits) } else [#fmt(r.mean, digits: digits) #text(fill: ink2, size: 0.85em)[[#fmt(r.lo, digits: digits), #fmt(r.hi, digits: digits)]]]))),
    )).flatten(),
    [], align(center, axis + text(size: 7.5pt, fill: ink2, unit)), [],
  )
}

// Mean loss per trick, one line per agent, labelled at its right end.
#let trick-lines(agents) = {
  let w = 11.5cm
  let h = 4.6cm
  let ymax = calc.max(1, ..agents.map(a => a.lossByTrick.filter(v => v != none)).flatten())
  let ymax = calc.ceil(ymax / 2) * 2
  let x(i) = i / 7 * w
  let y(v) = h - v / ymax * h
  box(width: w + 3.6cm, height: h + 1cm, {
    for t in range(0, ymax + 1, step: calc.max(1, int(ymax / 4))) {
      place(dy: y(t), line(start: (0pt, 0pt), end: (w, 0pt), stroke: 0.3pt + rule-c))
      place(dx: -0.9cm, dy: y(t) - 0.2cm, box(width: 0.75cm, align(right, text(size: 7.5pt, fill: ink2, str(t)))))
    }
    for i in range(8) {
      place(dx: x(i) - 0.5cm, dy: h + 0.15cm, box(width: 1cm, align(center, text(size: 7.5pt, fill: ink2, str(i + 1)))))
    }
    place(dx: w / 2 - 1.5cm, dy: h + 0.55cm, box(width: 3cm, align(center, text(size: 7.5pt, fill: ink2, "trick"))))
    for a in agents {
      let c = series.at(a.slot)
      let pts = a.lossByTrick.enumerate().filter(p => p.at(1) != none).map(p => (x(p.at(0)), y(p.at(1))))
      if pts.len() > 1 {
        for i in range(pts.len() - 1) {
          place(line(start: pts.at(i), end: pts.at(i + 1), stroke: (paint: c, thickness: 1.6pt, dash: if a.probes { none } else { "dashed" })))
        }
      }
      for p in pts {
        place(dx: p.at(0) - 3pt, dy: p.at(1) - 3pt, circle(radius: 3pt, fill: if a.probes { c } else { white }, stroke: 1pt + if a.probes { white } else { c }))
      }
    }
    // End labels, pushed apart so they never overlap.
    let ends = agents
      .map(a => (a: a, pts: a.lossByTrick.enumerate().filter(p => p.at(1) != none)))
      .filter(e => e.pts.len() > 0)
      .map(e => (name: e.a.name + if e.a.probes { "" } else { " (control)" }, x: x(e.pts.last().at(0)), y: y(e.pts.last().at(1))))
      .sorted(key: e => e.y)
    let placed = ()
    for e in ends {
      let yy = if placed.len() > 0 { calc.max(e.y, placed.last() + 0.38cm) } else { e.y }
      placed.push(yy)
      place(dx: e.x + 0.25cm, dy: yy - 0.2cm, text(size: 8pt, e.name))
    }
    place(dx: -0.9cm, dy: -0.55cm, text(size: 7.5pt, fill: ink2, "¢ per decision"))
  })
}

#let card(code) = {
  let c = suit-c.at(code.at(0))
  box(
    inset: (x: 0.32em, y: 0.22em),
    radius: 2.5pt,
    stroke: 0.6pt + c,
    fill: c.lighten(88%),
    text(size: 8.5pt, weight: "bold", fill: c.darken(25%), code),
  )
}

#let probed = d.agents.filter(a => a.probes)
#let agent-row(a) = (label: a.name + if a.probes { "" } else { " (control)" }, slot: a.slot, hollow: not a.probes)

// ---------- Title ----------
#align(left)[
  #text(size: 9pt, fill: accent, tracking: 0.08em, smallcaps[Stammtischprotokoll · #d.number])
  #v(0.2em)
  #text(size: 21pt, weight: "bold")[Language models at the Schafkopf table]
  #v(-0.3em)
  #text(size: 12.5pt, style: "italic", fill: ink2)[An automatic report on #probed.len() agents, #d.agents.map(a => a.deals).sum() deals and what they believed about the cards they could not see]
  #v(0.6em)
  #text(size: 9.5pt)[The automatic scribe of the _Wirtshaus der Maschinen_ #h(0.6em) · #h(0.6em) #d.date #h(0.6em) · #h(0.6em) seed list #raw(d.seedList) #if d.commit != none [#h(0.6em) · #h(0.6em) commit #raw(d.commit.slice(0, 7))]]
]
#v(0.4em)
#line(length: 100%, stroke: 0.6pt + ink)
#v(0.2em)

#block(fill: paper-tint, inset: 1em, radius: 3pt, width: 100%)[
  #text(weight: "bold")[Abstract] #h(0.4em) #tag[generated from the numbers]
  #v(0.2em)
  #d.abstract
]

#let total-deals = d.agents.map(a => a.deals).sum()
#let total-asked = d.agents.map(a => a.rq1.asked).sum()
#let total-cost = d.agents.map(a => a.cost.totalUsd).sum()
#let hero(value, label) = box(width: 25%, align(center)[
  #text(size: 17pt, weight: "bold", value) \
  #text(size: 8.5pt, fill: ink2, label)
])
#v(0.3em)
#hero(str(total-deals), "deals played")#hero(str(total-asked), "decisions asked")#hero("$" + fmt(total-cost, digits: 2), "spent on API calls")#hero(str(d.agents.map(a => a.rq1.errors.values().sum(default: 0)).sum()), "unusable answers")

= The table

Schafkopf is the Bavarian trick-taking game for four. Thirty-two cards, eight to a hand; Obers and Unters are always
trump; in the common _Sauspiel_ the declarer calls an Ace and whoever holds it becomes a secret partner, unknown to
everybody until the Ace is played. Every decision is therefore made under uncertainty about the cards _and_ about
who plays with whom – the part language models are least prepared for.

Each agent sat in one seat against three _Profi_ bots, the game's strongest AI. Every shuffle was played four times,
with the agent in each seat, and again with a Profi bot and with a random legal player in that seat, so that results
are compared on identical cards (duplicate deals). Each decision with more than one legal option was one request:
the rules, the table as the seat could see it and a numbered list of legal actions. After the first card of tricks
2, 4 and 6 the conversation went on with a question about beliefs – who is the partner, how many trumps does each
player hold – asked after the card was chosen, so it could not change it.

#figure(
  table(
    columns: (auto, auto, auto, auto, auto, auto),
    stroke: none,
    align: (left, left, left, left, center, right),
    table.hline(stroke: 0.8pt),
    table.header([*Agent*], [*Model*], [*Provider*], [*Reasoning*], [*Probes*], [*Deals*]),
    table.hline(stroke: 0.4pt),
    ..d.agents.map(a => (
      [#box(circle(radius: 3pt, fill: if a.probes { series.at(a.slot) } else { white }, stroke: 1pt + series.at(a.slot))) #a.name],
      text(size: 8.5pt, raw(a.model)),
      if a.provider == none { "any" } else { a.provider },
      a.reasoning,
      if a.probes { "yes" } else { "no" },
      str(a.deals),
    )).flatten(),
    table.hline(stroke: 0.8pt),
  ),
  caption: [The agents. The provider is pinned with fallbacks off; temperature 0, 16 384 tokens per request.],
)

= Rules and answer format

#figure(
  table(
    columns: (1fr, auto, auto, auto, auto, auto),
    column-gutter: 1.1em,
    stroke: none,
    align: (left, right, right, right, right, right),
    table.hline(stroke: 0.8pt),
    table.header([*Agent*], [*Asked*], [*Forced*], [*Format* \ *errors*], [*Cut off*], [*Fallbacks*]),
    table.hline(stroke: 0.4pt),
    ..d.agents.map(a => (
      agent-row(a).label,
      str(a.rq1.asked),
      str(a.rq1.forced),
      pct(a.rq1.firstAnswerFormatErrorRate),
      pct(a.rq1.firstAnswerTruncatedRate),
      pct(a.rq1.fallbackRate),
    )).flatten(),
    table.hline(stroke: 0.8pt),
  ),
  caption: [First answers to asked decisions. _Format errors_: no JSON, unknown or illegal action. _Cut off_: the
    model spent its token limit (mostly on reasoning) before answering. _Fallbacks_: still unusable after two retries,
    so the Profi bot decided. Forced decisions had one legal option and were not asked.],
)

= Decisions

== Money on identical cards

#let money-rows = d.agents.map(a => agent-row(a) + (mean: a.money.vsReference.mean, lo: a.money.vsReference.lo, hi: a.money.vsReference.hi))
#let mlo = calc.min(-20, ..money-rows.map(r => r.lo))
#let mhi = calc.max(10, ..money-rows.map(r => r.hi))
#let step = if mhi - mlo > 120 { 40 } else if mhi - mlo > 60 { 20 } else { 10 }
#let mlo = calc.floor(mlo / step) * step
#let mhi = calc.ceil(mhi / step) * step
#figure(
  forest(money-rows, mlo, mhi, range(mlo, mhi + 1, step: step), unit: "cents per deal, agent minus Profi bot in the same seat"),
  caption: [Money per deal against the Profi bot in the same seat on the same cards, with 95 % bootstrap intervals
    over seeds. Left of the dashed line the agent lost money where the bot would not have. Hollow: the same agent
    without belief probes.],
)

On the same deals the random legal player lost #fmt(-d.agents.at(0).money.random, digits: 0) ¢ per deal and the
Profi bot #signed(d.agents.at(0).money.reference, digits: 1) ¢ – the floor and the yardstick.

#if d.agents.any(a => a.cardLoss != none) [
  == Card play

  #let loss-rows = d.agents.map(a => agent-row(a) + if a.cardLoss == none { (mean: none, lo: none, hi: none) } else { (mean: a.cardLoss.mean, lo: a.cardLoss.lo, hi: a.cardLoss.hi) })
  #let lhi = calc.ceil(calc.max(4, ..loss-rows.filter(r => r.hi != none).map(r => r.hi)))
  #figure(
    forest(loss-rows, 0, lhi, range(0, lhi + 1, step: if lhi > 8 { 2 } else { 1 }), zero: none, unit: "cents per decision", digits: 2, signed-values: false),
    caption: [Card-play loss per decision: how many cents worse the chosen card is than the best card, valued by a
      double-dummy Perfect-Information Monte Carlo reference (32 sampled deals consistent with what the seat knew, each
      solved exactly). 0 means the reference agrees. Only the agents' own answers; fallbacks excluded.],
  )

  #figure(
    trick-lines(d.agents),
    caption: [Mean card-play loss by trick. Early tricks hide the most; the endgame, with few cards left, is
      nearly open. Dashed: without belief probes.],
  )
]

== Bidding

#let types = ("sau", "wenz", "solo", "wenz-tout", "solo-tout").filter(t => d.agents.any(a => t in a.games))
#let names = (sau: "Sauspiel", wenz: "Wenz", solo: "Solo", "wenz-tout": "Wenz Tout", "solo-tout": "Solo Tout")
#figure(
  table(
    columns: (auto, ..types.map(_ => 1fr)),
    stroke: none,
    align: (left, ..types.map(_ => right)),
    table.hline(stroke: 0.8pt),
    table.header([*Agent*], ..types.map(t => [*#names.at(t)*])),
    table.hline(stroke: 0.4pt),
    ..d.agents.map(a => (
      agent-row(a).label,
      ..types.map(t => if t in a.games and a.games.at(t).n > 0 [#a.games.at(t).won / #a.games.at(t).n] else [–]),
    )).flatten(),
    table.hline(stroke: 0.4pt),
    [_Profi bot, same deals_],
    ..types.map(t => {
      let g = d.agents.at(0).games.at(t, default: (refN: 0, refWon: 0))
      if g.refN > 0 [#g.refWon / #g.refN] else [–]
    }),
    table.hline(stroke: 0.8pt),
  ),
  caption: [Games the agent announced and played as declarer: won / announced. A Solo or Wenz is played alone against
    three and pays five times a Sauspiel.],
)

= Beliefs

Twice per deal on average the agents were asked what they believed. The answers are compared with the _honest
posterior_: every distribution of the hidden cards consistent with what the seat had seen – cards played, the rules,
the bids, Kontra and Re – counted as equally likely. A careful card counter knows this much; a player who also reads
the others' habits can know more.

#let tvd-rows = probed.map(a => agent-row(a) + if a.partner == none { (mean: none, lo: none, hi: none) } else { (mean: a.partner.tvd.mean, lo: a.partner.tvd.lo, hi: a.partner.tvd.hi) })
#let trump-rows = probed.map(a => agent-row(a) + if a.trumps == none { (mean: none, lo: none, hi: none) } else { (mean: a.trumps.maePosterior.mean, lo: a.trumps.maePosterior.lo, hi: a.trumps.maePosterior.hi) })
#figure(
  stack(
    spacing: 0.9em,
    text(size: 9pt, style: "italic")[Who is the partner? Distance to the posterior (0 = identical, 1 = opposite)],
    forest(tvd-rows, 0, 0.5, (0, 0.1, 0.2, 0.3, 0.4, 0.5), zero: none, unit: "total variation distance", digits: 2, signed-values: false),
    text(size: 9pt, style: "italic")[How many trumps does each player hold? Error against the posterior's expectation],
    forest(trump-rows, 0, 1.5, (0, 0.5, 1, 1.5), zero: none, unit: "trumps", digits: 2, signed-values: false),
  ),
  caption: [Stated beliefs against the honest posterior, with 95 % bootstrap intervals over seeds.],
)

#figure(
  table(
    columns: (1fr, auto, auto, auto, auto, auto),
    column-gutter: 1.1em,
    stroke: none,
    align: (left, right, right, right, right, right),
    table.hline(stroke: 0.8pt),
    table.header([*Agent*], [*Partner* \ *questions*], [*Brier* \ *agent*], [*Brier* \ *posterior*], [*Trump error* \ *agent*], [*Trump error* \ *posterior*]),
    table.hline(stroke: 0.4pt),
    ..probed.map(a => (
      a.name,
      if a.partner == none { "0" } else { str(a.partner.n) },
      if a.partner == none { "–" } else { fmt(a.partner.brier, digits: 2) },
      if a.partner == none { "–" } else { fmt(a.partner.brierPosterior, digits: 2) },
      if a.trumps == none { "–" } else { fmt(a.trumps.maeTruth, digits: 2) },
      if a.trumps == none { "–" } else { fmt(a.trumps.maeTruthPosterior, digits: 2) },
    )).flatten(),
    table.hline(stroke: 0.8pt),
  ),
  caption: [Against the truth: Brier score of the partner belief (lower is better) and mean absolute error of the trump
    counts, for the agent and for the posterior on the same questions. Where the agent beats the posterior, it has
    read more than the rules from the table.],
)

= Cost

#figure(
  table(
    columns: (1fr, auto, auto, auto, auto, auto),
    column-gutter: 1.1em,
    stroke: none,
    align: (left, right, right, right, right, right),
    table.hline(stroke: 0.8pt),
    table.header([*Agent*], [*Total*], [*Per deal*], [*Latency* \ *median*], [*Latency* \ *p95*], [*Prompt tokens* \ *from cache*]),
    table.hline(stroke: 0.4pt),
    ..d.agents.map(a => (
      agent-row(a).label,
      "$" + fmt(a.cost.totalUsd, digits: 2),
      fmt(a.cost.perDealCents, digits: 2) + " ¢",
      fmt(a.cost.latencyP50s, digits: 1) + " s",
      fmt(a.cost.latencyP95s, digits: 1) + " s",
      pct(a.cost.cachedShare),
    )).flatten(),
    table.hline(stroke: 0.8pt),
  ),
  caption: [API cost as reported by the provider, including belief probes and retries; latency per request; share of
    prompt tokens served from the provider's prompt cache.],
)

= From the table

Nobody asked the agents to talk, but the answer format allowed a short remark to the table. A selection, unedited:

#for c in d.comments {
  block(inset: (left: 1em, y: 0.1em), breakable: false)[
    #text(style: "italic")[“#c.text”] #h(0.4em) #text(size: 8.5pt, fill: ink2)[— #c.agent, #if c.phase == "play" [trick #c.trick] else [#c.phase]]
  ]
}

#if d.highlight != none [
  #let hl = d.highlight
  #block(breakable: false)[
  = The decision of the evening

  The most expensive single card of all runs, by the reference's valuation.

  #block(fill: paper-tint, inset: 1em, radius: 3pt, width: 100%)[
    #grid(
      columns: (auto, 1fr),
      column-gutter: 1em,
      row-gutter: 0.65em,
      text(fill: ink2)[Agent], [#hl.agent, seat #hl.seat, deal #hl.deal, trick #hl.trick],
      text(fill: ink2)[Game], [#hl.game, declared by seat #hl.declarer#if hl.declarer == hl.seat [ (the agent)]],
      text(fill: ink2)[Hand], hl.hand.map(card).join(h(0.25em)),
      text(fill: ink2)[On the table], if hl.trickSoFar.len() == 0 [the agent leads] else { hl.trickSoFar.map(p => [seat #p.seat #card(p.card)]).join(h(0.8em)) },
      text(fill: ink2)[Played], [#hl.chosen],
      text(fill: ink2)[Best], [#hl.best – worth #fmt(hl.loss, digits: 0) ¢ more on average],
      text(fill: ink2)[Its reason], text(style: "italic")[“#hl.reason”],
      ..if hl.comment != "" { (text(fill: ink2)[To the table], text(style: "italic")[“#hl.comment”]) } else { () },
    )
  ]
]
]

#v(1em)
#block(stroke: 0.6pt + ink, inset: 1.1em, radius: 2pt, width: 100%)[
  #text(weight: "bold", size: 11pt)[Report of Reviewer 2] #h(0.4em) #tag[generated by fixed rules]
  #v(0.3em)
  #set text(size: 9.8pt)
  #for (i, p) in d.review.points.enumerate() [
    #block(spacing: 0.75em)[#text(weight: "bold")[#(i + 1).] #p]
  ]
  #v(0.3em)
  #text(weight: "bold")[Recommendation:] #d.review.verdict
]

#v(1.2em)
#line(length: 100%, stroke: 0.4pt + rule-c)
#set text(size: 8.5pt, fill: ink2)
#set par(justify: false)
*About this protocol.* Generated by `npm run lab -- protocol` from the raw run logs alone; no API call is made to
write it. Numbers come from the lab's analysis (`lab/analyze.ts`), card-play loss from the double-dummy reference
evaluator (`docs/lab/evaluator-validation.md`). The abstract and Reviewer 2 are text generated from those numbers by
fixed rules. This is an entertainment report on exploratory runs – not the pre-registered study, whose analysis
is fixed in advance. Code: github.com/huulanka/schafkopf.
