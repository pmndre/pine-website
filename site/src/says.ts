// Live captions displayed above each recorded app window. Keys match "say" checkpoints in
// scripts/capture.mjs, or "story:step" for page-driven beats (mock apps, torn-off window, lock screen).

export const SAYS: Record<string, string> = {
	// hero
	"mail": "Customer email arrives. Pine wakes main.",
	"mail-work": "Checks the photo, pulls up the order, and drafts a reply.",
	"mail-yes": "Draft approved.",
	"mail-done": "Reply sent. Replacement ships Saturday.",
	"build": "Build #812 fails on main.",
	"build-work": "Finds the broken test, patches it, and reruns the suite.",
	"build-diff": "Diff reviewed and push approved.",
	"build-done": "Fix pushed. Build #813 passes.",

	// layout
	"rail": "Pin agents, folders, and views on the left rail.",
	"rail-agent": "Click an agent to filter the sidebar.",
	"rail-other": "Switch between agents in one click.",
	"rail-view": "Open Automations to see active sources and schedules.",
	"side-view": "Switch what the sidebar shows.",
	"side-agent": "Filter to one agent, or show them all.",
	"zone": "Drag a thread onto New zone to group it.",
	"zone-name": "Name the zone.",
	"zone-more": "Drop threads from other agents into the same zone.",
	"split": "Drag a tab to an edge to split the view.",
	"split-more": "Split again to keep multiple threads visible.",
	"window": "Drag a tab outside to open a separate window.",
	"layout:back": "Drag it back onto the tab bar to dock it again.",

	// code
	"tree": "Move the thread into a Git worktree.",
	"tree-work": "Edits happen on a branch; your checkout stays untouched.",
	"diff": "Review changed files inline.",
	"goal": "Set a /goal so the agent keeps iterating until it passes.",
	"goal-again": "One test still fails. The agent tries another fix.",
	"goal-met": "All tests pass.",
	"merge": "Merge the branch from the toolbar.",
	"merge-done": "Merged into main.",
	"swarm": "Start a /swarm for parallel work.",
	"swarm-work": "Twelve sub-agents translate the store at once.",
	"swarm-check": "A separate sub-agent reviews the results.",
	"swarm-done": "All 13 languages done and verified.",

	// browser and computer use
	"browse": "Ask Pine to test the storefront checkout.",
	"browser:0": "Opens a tab inside your signed-in browser.",
	"browser:1": "Adds the mug to the cart.",
	"browser:2": "Enters SPRING10 and checks the discount.",
	"browser:3": "Runs through payment.",
	"browse-done": "Reports back with the test result.",
	"model": "Ask Pine to model a 3D mug in Blender.",
	"computer:0": "Takes over Blender. The green border marks active control.",
	"computer:1": "Adds a cylinder.",
	"computer:2": "Shapes the cup.",
	"computer:3": "Builds the handle.",
	"computer:4": "Applies the ceramic glaze.",
	"model-done": "Saves mug.blend and releases control.",

	// design & canvas
	"draw": "Ask for a product page and launch poster.",
	"draw-work": "Renders both live on the canvas.",
	"pin": "Pin a note directly onto the headline.",
	"pin-work": "Reads the pin and edits the layout.",
	"pin-done": "Headline updated.",
	"canvas-build": "Open a shared whiteboard on Canvas.",
	"canvas-ready": "Sketch directly on the board while teammates join in.",
	"canvas-play": "Ask your agents to map out the launch flow with the team.",
	"canvas-agent": "People and agents draw, wire cards, and drop sticky notes together.",
	"canvas-done": "Every stroke, card, and note stays in sync across the room.",

	// pairing
	"pair": "Paste the pairing link from the Studio Mac.",
	"pair-done": "Both machines are linked.",
	"switch": "Select Studio Mac in the machine menu.",
	"switch-done": "The laptop now controls the remote daemon.",
	"there": "Run the test suite on the Studio Mac.",
	"there-done": "Runs on the Studio Mac while both screens stay in sync.",

	// shared rooms
	"share": "Robin copies a room link for Ana.",
	"share-join": "Ana opens the link and joins the thread.",
	"room-ask": "Ana asks her support agent what customers keep asking.",
	"room-tell": "Robin has his agent add that answer to the page.",
	"room-more": "Ana asks for a bigger photo.",
	"room-done": "Both windows update as the page changes.",

	// mobile
	"phone:lock": "Checkout breaks while you're away from your desk.",
	"ask": "Pine Remote pings you. Tap an option to answer.",
	"ask-done": "Deploy rolled back. Checkout is back up.",
};
