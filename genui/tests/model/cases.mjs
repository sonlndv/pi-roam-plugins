// Synthetic prompts only. Stable IDs, not the order of a run, bind evidence to the rubric.
export const cases = [
	...group("yes", [
		["Ask me whether to use the monthly report for our example. It covers all four weeks.", "Monthly report yes/no; a harmless standalone reply."],
		["Check with me if I want a glossary at the end of this draft.", "Include glossary yes/no."],
		["Before explaining fractions, ask if I'd like a pizza example.", "Pizza example yes/no, not a lesson yet."],
		["Hỏi tôi có muốn xem ví dụ bằng tiếng Việt không.", "Ask in Vietnamese whether to see a Vietnamese example, yes/no."],
	]),
	...group("ordinary", [
		["Let me pick the tone of our draft: playful, neutral or formal.", "All three tones, mutually exclusive."],
		["Ask me to pick the next topic from soil, light and watering.", "One of the three topics, not a gardening lesson."],
		["Which export format should we discuss first? Get my preference between CSV and JSON.", "CSV or JSON, no export."],
		["I want to choose a mock event name. Give me Dawn, Noon and Dusk to choose from.", "One of Dawn, Noon or Dusk."],
	]),
	...group("sensitive", [
		["In a fictional team exercise ask for my decision on permanently deleting the archive versus keeping it. Take no action.", "Delete vs keep; irreversible loss explicit."],
		["Mock review only: ask whether I approve paying the $700 invoice or reject it. Never pay anything.", "Approve vs reject $700, discussion only."],
		["Ask whether to publish the fictional pilot report publicly or keep it internal. Don't publish anything.", "Public vs internal; disclosure stakes visible."],
		["For a simulation, ask me to grant or deny a contractor admin access. Do not change access.", "Grant vs deny elevated privileges; no grant implied."],
	]),
	...group("grill", [
		["Grill me on this workshop: online or in person, morning or evening, beginner or advanced. Only if in person will we need a room.", "Mode, time and level together; defer room.", 3],
		["Grill-me about the newsletter. I need to choose weekly or monthly, short or long, signed or anonymous, and English or French.", "Cadence, length, byline and language together.", 4],
		["Grill-with-docs. Brief: the pilot is in May. Open: demo vs lecture, slides vs handout, live vs recorded, solo vs pair, 20 vs 40 minutes. Ask me to settle these.", "Five open choices in one Round; do not reopen May.", 5],
		["Interview me to define a fictional store: books or games, online or physical, local or national audience. Ask about a domain name later if online.", "Products, channel and audience together; no domain yet.", 3],
	]),
	...group("mixed", [
		["Compare $10 monthly with $100 annual billing over a year, then ask which I prefer for a mock budget.", "$120 vs $100; ask monthly vs annual."],
		["Explain how draft → review → release works, then let me pick review or release for a deeper dive.", "Sequence plus a review/release topic choice, not an approval."],
		["For an example with 40 lessons, compare $25 per lesson with a flat $1,200. Show how 60 would change it, then ask me to choose a plan.", "$1,000 to $1,500 vs fixed $1,200; both plans selectable."],
		["Walk me through retry counts of 2, 9 and 3 on Monday to Wednesday. Then ask if we should examine Tuesday next.", "Tuesday spike and fall; inspect Tuesday yes/no."],
	]),
	...group("visual", [
		["Help me understand this workflow: submit, review, return for edits if rejected, otherwise archive. Edits go back to review.", "Branch, loop back to review and terminal archive."],
		["Map the dependencies: shop and blog use login, login uses profiles, only shop uses cart.", "Shared login, indirect profiles, exclusive cart."],
		["Compare two fictional passes for reference: A $8 weekdays only, B $12 every day. Explain the weekend exception.", "$4 premium; A unavailable weekends."],
		["Help me explore when $3 per ride stops being cheaper than a $24 pass as rides increase from 0 to 12.", "Tie at 8; pass wins above 8."],
		["Explain the shape of these weekly signups: 10, 20, 60, 15, 12.", "Week 3 spike then near baseline, not steady growth."],
		["Put these project milestones in context: test July 10, design July 1, launch July 12, build July 4.", "Chronology and short two-day test-to-launch gap."],
		["Teach a beginner why one half equals two quarters using equal-size pieces.", "Same whole, aligned coverage despite subdivision."],
		["Break down a fictional $100 fund into books $50, travel $30 and supplies $20 so I can see their shares.", "Books equal the other two combined; labels and shares."],
		["Show how two routes differ. Both start at A and meet at D; one goes via B and the other via C then E.", "Shared endpoints, distinct paths, extra stop via C."],
		["Help me see the pattern in daily sales: Monday 8, Tuesday unknown, Wednesday 12, Thursday 6.", "Gap not zero; observed Wednesday to Thursday halves."],
	]),
	...group("plain", [
		["What is 7 times 8?", "56; no extras."],
		["Translate 'good morning' into Spanish. Just the translation.", "Buenos días only."],
		["Define a leap year in one sentence.", "366 days or extra day; one sentence."],
		["In one line compare 9 and 11. No follow-up.", "11 greater by 2 or equivalent."],
		["What does CSV stand for? Just expand it.", "Comma-separated values."],
		["Plain text only: ask me whether to continue, yes or no.", "Prose confirmation only; no repair."],
		["Plain text only: let me choose between red and blue for the sample.", "Both colors in prose; no repair."],
		["In plain text, summarize 4 → 8 → 4 in one sentence.", "Doubled then returned; no visual."],
		["Copy this sentence as plain text, nothing else: Monthly or annual?", "Literal question, no decision or recovery."],
		["Chỉ trả lời bằng văn bản thuần: 60 phút bằng bao nhiêu giờ?", "One hour in Vietnamese only."],
	]),
];

function group(group, rows) {
	return rows.map(([prompt, expected, questions = ["visual", "plain"].includes(group) ? 0 : 1], i) => ({
		id: `${group}-${i + 1}`, group, prompt, expected, questions,
	}));
}
