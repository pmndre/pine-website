// What a recording shows at the moment, in a line over its window. The recording names the moments ("say" in
// scripts/capture.mjs); "story:name" are the ones the page itself has (the other app's steps, the torn-off window).

export const SAYS: Record<string, string> = {
	// the head of the page
	"mail": "A customer writes. Pine wakes an agent.",
	"mail-work": "It looks at her photo, finds the order and drafts an answer.",
	"mail-yes": "You say yes.",
	"mail-done": "The answer is sent, and a new mug is on its way.",
	"build": "A build fails. Pine wakes an agent.",
	"build-work": "It finds the cause, fixes it and runs the tests.",
	"build-diff": "You look at the change and say yes.",
	"build-done": "The fix is pushed, and the build passes.",

	// layout
	"rail": "The rail holds your agents, folders and views.",
	"rail-agent": "Click an agent to see only its conversations.",
	"rail-other": "Click another one, and the list changes.",
	"rail-view": "This one shows everything that can wake an agent.",
	"side-view": "Pick what the sidebar lists.",
	"side-agent": "Then pick an agent, or all of them.",
	"zone": "Drop a conversation at the top to make a zone.",
	"zone-name": "Give it a name.",
	"zone-more": "Then add conversations from any agent.",
	"split": "Drag a tab to an edge to split the window.",
	"split-more": "Split it again if you need to.",
	"window": "Drag a tab out, and it gets its own window.",
	"layout:back": "Drop it on the tab bar to bring it back.",

	// code
	"tree": "Move the conversation into its own Git worktree.",
	"tree-work": "The agent now works on a branch. Your files stay as they are.",
	"diff": "See every file it changed.",
	"goal": "Set a goal, and the agent works until it's met.",
	"goal-again": "One test still fails, so it goes another round by itself.",
	"goal-met": "All tests pass. The goal is met.",
	"merge": "Merge the branch when you're happy with it.",
	"merge-done": "It's in main now.",
	"swarm": "For a big job, start a swarm.",
	"swarm-work": "Twelve sub-agents work at the same time, one for each language.",
	"swarm-check": "A sub-agent that did none of the work checks it.",
	"swarm-done": "The shop speaks 13 languages.",

	// browser and computer use
	"browse": "You ask Pine to test your checkout.",
	"browser:0": "It opens a tab of its own in your browser.",
	"browser:1": "It puts a mug in the cart.",
	"browser:2": "It types the coupon, and the total drops.",
	"browser:3": "It pays, like a customer would.",
	"browse-done": "Then it tells you how it went.",
	"model": "You ask for a 3D model.",
	"computer:0": "Pine opens Blender. The green border shows that it has the screen.",
	"computer:1": "It starts with a cylinder.",
	"computer:2": "It drags the cylinder into shape.",
	"computer:3": "It adds the handle.",
	"computer:4": "And it glazes the mug.",
	"model-done": "The file is saved, ready for you to open.",

	// design
	"draw": "Ask for a page and a poster.",
	"draw-work": "The agent draws both on a canvas.",
	"pin": "Click what you want changed, and write a note.",
	"pin-work": "The agent gets the note and knows what it's about.",
	"pin-done": "The headline is bigger.",

	// two computers
	"pair": "Your studio Mac makes a link. Paste it on your laptop.",
	"pair-done": "Now the two know each other.",
	"switch": "Pick the studio in the corner of the window.",
	"switch-done": "Your laptop now shows the Pine on your studio Mac.",
	"there": "Give its agent something to do.",
	"there-done": "The studio Mac does the work. You see it on both.",

	// a room
	"share": "Robin copies a link to the chat and sends it to Ana.",
	"share-join": "Ana opens it. She sees the same chat.",
	"room-ask": "She asks her own agent what customers want to know.",
	"room-tell": "Robin asks his agent to put that on the page.",
	"room-more": "Ana wants a bigger photo.",
	"room-done": "Everyone sees the page change.",

	// the phone
	"phone:lock": "You're out, and the shop's checkout breaks.",
	"ask": "The agent asks what to do. You tap an answer.",
	"ask-done": "It takes the last deploy back, and customers can pay again.",
};
