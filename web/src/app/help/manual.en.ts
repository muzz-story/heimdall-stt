import type { Manual, ManualKey } from './manual';

/** 사용 설명 영어판이에요. 한국어판(manual.ts)과 같은 순서로 같이 고쳐요. */
export const MANUALS_EN: Readonly<Record<ManualKey, Manual>> = {
	env: {
		title: 'Step 1 · Environment',
		summary: 'The studio reads this PC\'s GPU, driver, runtime and storage, and tells you how far you can train here.',
		steps: [
			'Check that the four boxes at the top (GPU, driver, runtime, storage) are all fine.',
			'Under "Training methods for this PC", see which of light, balanced and full works here. Run the ones that don\'t in the cloud from step 7.',
			'When the "Readiness checklist" is complete, go to step 2, Import data.',
		],
		tips: [
			'The verdict uses the GPU memory free right now. Closing other programs that use the GPU raises it.',
			'Apple silicon Macs are judged by unified memory (fp32, so the need is counted twice).',
		],
		cautions: ['Fix yellow and red items as the note beside them says, then reload the page.'],
	},
	import: {
		title: 'Step 2 · Import data',
		summary: 'Collect audio and record where it came from (source, license, consent) in the source ledger. Sources keep you safe when you publish later.',
		steps: [
			'First add a source id, kind and license under "Add a source" at the bottom (once per source).',
			'For your own recordings, pick files under "My recordings", set the source, speaker and recording setting, then "Upload and import". Tick that everyone recorded agreed.',
			'For large downloaded data such as AI Hub, enter the WSL folder path and "Import folder" (admins only).',
			'For a public Hugging Face dataset, enter the repository and split and "Import repository". Labels come along. If the text or speaker columns have other names, fill in "Text column" and "Speaker column" (empty means common names are tried). Check "Size" first for size and disk needs, and use 1 or 2 for "Files to import" when testing.',
			'Follow progress in the "Import jobs" list, then go to step 3.',
		],
		tips: [
			'With a speaker set, the eval set is split by speaker. Empty means each recording counts as its own speaker.',
			'With a recording setting (meeting, phone, lecture …) the evaluation screen shows scores per setting.',
			'Turning off "OK to upload to the cloud" leaves that source\'s clips out of cloud training packages.',
			'If the PC shuts down or services restart mid-job, a worker resumes it after a minute (up to 3 times). "Retry" queues a failed or stopped job again and skips files already downloaded.',
			'"Clear" removes only failed or stopped job rows and their logs (admin or whoever started them). Imported recordings and clips stay.',
			'A repository import writes about 4 times the downloaded parquet to disk (parquet plus wav clips). It won\'t start unless 10GB stays free afterwards, and checks again per file so it can stop midway.',
			'AI Hub transcript marks in labels (n/, o/, (6층)/(육 층) …) are cleaned on import. Utterances with inaudible parts ((())) are not confirmed and go to step 4 for review.',
		],
		cautions: [
			'Never import commercial STT API output as labels.',
			'Copy license and terms text exactly as the provider states it.',
		],
	},
	preprocess: {
		title: 'Step 3 · Preprocess',
		summary: 'On import, audio is converted to 16 kHz mono and cut into clips of 30 seconds or less with voice activity detection (VAD). Nothing to press here.',
		steps: [
			'In "Before and after", check that files → clips and durations look right.',
			'Listen to "Flagged clips" (no speech and so on) and flag or skip odd ones in step 4.',
			'"Make AI drafts" adds Whisper large-v3 drafts to new clips (a GPU job). Then go to step 4.',
		],
		tips: [
			'Background noise is kept. A model that learns real conditions does better on real audio.',
			'The AI draft button is on only when there are new clips without drafts.',
		],
	},
	review: {
		title: 'Step 4 · Transcribe · review',
		summary: 'Listen to AI drafts, fix them and confirm. Confirmed text becomes the label for training and evaluation.',
		steps: [
			'The list on the left starts with clips the AI is least sure of. Filter by status (AI draft, confirmed, no label) with the chips above.',
			'Play the clip and fix the "Final transcript" box. Orange underlines mark words the AI is unsure of.',
			'Turn on the heavy noise, overlapping speakers or no speech (empty label) flags only when needed.',
			'Move on with "Confirm and next". When unsure, "Skip".',
		],
		tips: [
			'Shortcuts: Space play (outside the text box), Enter confirm, Ctrl+← / → previous and next clip.',
			'Use 0.75× and repeat to hear hard parts again.',
			'Numbers and spacing follow the "Transcription rulebook". To change a rule, "Edit as a new version".',
			'If the speaker is wrong, "Change speaker" (applies from the next eval set version). Who edited and the history are kept automatically.',
		],
	},
	evalset: {
		title: 'Step 5 · Eval set',
		summary: 'Split off and lock the exam papers (dev and test) that measure the model, by speaker. They never go into training.',
		steps: [
			'Pick a split ratio (10, 15 or 20%). Dev and test take half each.',
			'To check other speaking styles too, pick a public data source as the general check set.',
			'Review speakers and clips in the preview, name it and "Lock eval set".',
			'Below, "Make training dataset" builds the training set that pairs with that eval set. Step 7 trains on it.',
		],
		tips: [
			'A locked eval set can\'t change. To widen it, make the next version (eval-v2 …).',
			'If there are too few speakers, the preview says why. Collect more speakers or change the ratio.',
		],
		cautions: ['Open test only once, for the final report in step 8. Every opening is logged.'],
	},
	models: {
		title: 'Step 6 · Choose a model',
		summary: 'Instead of starting from scratch, pick a trained Whisper and teach it more of your language. Measure on your eval set first, then choose.',
		steps: [
			'Under "Quick scout test", pick the eval set and rulebook.',
			'In the candidates table, "Measure" scores the original model\'s dev CER (a GPU job, a few minutes).',
			'Look at score, size and whether it fits this PC, then "Train this model". Models too heavy for this PC get "Cloud training".',
		],
		tips: [
			'CER is the character error rate, so lower is better.',
			'Check the flow with a small model (tiny, base) first, then move to a large one to save time.',
		],
	},
	train: {
		title: 'Step 7 · Train',
		summary: 'See how far training has come, when it ends and whether it is learning well. Training keeps running when you close the window.',
		steps: [
			'Pick a job under "Training jobs" at the top. For a new run, "New experiment".',
			'Watch the loss line (going down means learning) and the dev CER dots each epoch.',
			'On the side, check GPU use and memory (every 5 seconds), peak VRAM and checkpoints.',
			'The "Now" line and the "Job log" below show what happens while the progress line pauses: loading the model, data, dev scoring, saving.',
			'When it ends, go to step 8, Evaluate.',
		],
		tips: [
			'If GPU memory runs out, the batch shrinks and training resumes from the last checkpoint automatically.',
			'Stop to end it (there is no pause). The experiment chip shows the settings and who started it.',
		],
	},
	'train-new': {
		title: 'Step 7 · New experiment',
		summary: 'Pick a preset and the rest is filled in from the parent experiment or this PC. Creating it queues training right away.',
		steps: [
			'Pick the base model, training dataset and transcription rulebook.',
			'Pick a preset: light (decoder only), balanced (LoRA, recommended) or full (full fine-tuning). A mark appears if it is tight on this PC.',
			'Turn on data augmentation (masking, speed, noise, phone quality) as needed.',
			'Set the parent to compare with, repeats and a note, then "Create and train". If it is too much for this PC, "Train in the cloud".',
		],
		tips: [
			'With a parent, only the changes are recorded, so comparing is easy.',
			'Three repeats take three times as long but show with mean and range whether a difference is real. Use them for important comparisons.',
			'Noise mixing needs 16 kHz wav files in the data folder\'s noise/.',
		],
	},
	'train-cloud': {
		title: '7-1 · Cloud training package',
		summary: 'Bundle code, settings and data lists into one zip so training too heavy for this PC runs on a cloud GPU.',
		steps: [
			'Pick an experiment at the top right.',
			'Choose whether to include audio (one zip does it all) or only lists, then "Make package".',
			'Unzip on the cloud GPU and run bash run.sh (see the package README).',
			'When done, put the result.tgz you got into "Import result". It is scored again on this PC\'s dev automatically.',
		],
		tips: [
			'Keys, tokens and the test split never go into the package.',
			'Clips from sources that block cloud upload are left out, and the count is shown.',
			'"Which GPU should I rent?" gives guidance by model size.',
		],
	},
	evaluate: {
		title: 'Step 8 · Evaluate',
		summary: 'Score the experiment model on dev, compare with the original and judge whether the result can be trusted. The final report on test happens once.',
		steps: [
			'Pick an experiment at the top right.',
			'"Queue N missing scores" runs dev, general and long-file scoring for the original and seed models at once.',
			'"Scoring jobs" shows progress (clips, time left), the current step and errors. If one fails, "View log" for the reason, then "Retry".',
			'Read the "Can I trust this result?" verdict and the CER per item.',
			'"By sentence" shows sentences that are still wrong.',
			'Only when choosing is completely done, "Final score (open test)".',
		],
		tips: [
			'With several seeds, mean and range show whether a difference is chance.',
			'"Score again in deploy format" checks that the score holds after converting to CT2 int8.',
			'LoRA models are scored without merging (they are merged in memory only while scoring).',
		],
		cautions: ['If you change settings again after opening test, test is no longer a fair exam. Every opening is logged.'],
	},
	deploy: {
		title: 'Step 9 · Convert · deploy',
		summary: 'Convert the trained model to the format (CTranslate2) for where it will run (CPU or GPU), and measure accuracy again in that format.',
		steps: [
			'Pick a training result at the top right.',
			'Pick where it runs: CPU · int8 (recommended), GPU · int8 + fp16 or GPU · fp16.',
			'Press "Convert + score dev".',
			'In "Dev CER by deploy format", check that the gap to the original is small.',
			'Use the code under "Use it like this" in other programs. Try it right away in step 10.',
		],
		tips: [
			'LoRA models are merged into the base automatically before converting.',
			'int8 is smaller and faster but the score can drop a little. This is where you measure that gap.',
		],
	},
	test: {
		title: 'Step 10 · Test',
		summary: 'Start an API server with the converted model and transcribe files or the microphone right away. If it works, bundle a public package.',
		steps: [
			'Under "API server", pick a model and "Start server".',
			'Under "Quick test", pick a file or record with the microphone. Download the result as TXT or SRT.',
			'For audio with several speakers, "Turn on speaker diarization" (needs a Hugging Face token in Settings).',
			'Add often-missed proper nouns to the "Term list". It applies right away without training.',
			'"Make Hugging Face package" bundles the model, model card and NOTICE.',
		],
		tips: [
			'Browsers allow the microphone only on https addresses or this PC (localhost).',
			'Public packages never contain training data (audio or labels).',
		],
	},
	experiments: {
		title: 'Experiments',
		summary: 'Every training run records data, settings, scores and who made it. Scores are dev seed means.',
		steps: [
			'Find an experiment in the table. Each row shows only what changed from the parent.',
			'Press "Add to compare" on two experiments, then "Compare two" to see changed settings and score differences.',
			'Below, check the files kept for that experiment (config.yaml, env.lock …).',
		],
		tips: ['Running the same settings again with another seed makes the mean and range more trustworthy.'],
	},
	settings: {
		title: 'Settings',
		summary: 'Set accounts and roles, training language, assistant and service keys. Only admins change language, assistant, keys and users.',
		steps: [
			'The first time, create the first admin under "Turn on sign-in" (only on the PC running the studio). After that every device signs in.',
			'Admins create other people\'s accounts and roles in the "Users" card. Share the first password, and the person changes it under "My account".',
			'To use the assistant, pick a provider, sign-in method and model, save, then enter an API key or sign in with OAuth.',
			'For speaker diarization, enter a Hugging Face token under "Service keys".',
			'To train on audio that isn\'t Korean, pick a language under "Training language" and save. Set it before importing data.',
			'To start over, an admin types reset in the confirm box of the "Reset" card and presses "Erase everything".',
		],
		tips: [
			'User names are 2–32 lowercase letters, digits, . _ - (for example minsu); passwords are 10–200 characters.',
			'Admins also manage accounts, keys and assistant settings; users do every other step. Server folder import is admin-only too.',
			'Keys you enter stay only on the PC running the studio and are never shown again.',
			'The training language is used by AI drafts, new experiments, public data import and quick test. Each experiment remembers its language, and scoring uses it.',
			'If every password is forgotten, reset one on the PC running the studio with heimdall-studio user password <name>.',
		],
		cautions: [
			'Before opening it on an internet address, create an admin account and use a long password.',
			'Reset can\'t be undone: clips, original recordings, experiments, models, scores, jobs and logs are erased; only accounts, keys, assistant settings, rulebooks and term lists stay. Stop running jobs and serving first.',
			'Sign in with ChatGPT from a browser on the PC running the studio (the return address is 127.0.0.1).',
		],
	},
	logs: {
		title: 'System log',
		summary: 'See who changed what, when and from where (audit log). Admins only; entries are deleted after 90 days.',
		steps: [
			'The table shows the latest first: time, who, action, target, result, address and details (job number, sign-in name).',
			'Enter a name under "Person" to see only that person\'s actions, or turn on "Failures only" for wrong passwords and blocked requests.',
			'Load older entries with "More" at the bottom.',
		],
		tips: [
			'If sign-in failures keep coming from an unknown address, change passwords and delete unused accounts.',
			'Requests, errors and worker activity (operations log) are kept per day in the data folder\'s logs/api.log and logs/worker-*.log.',
		],
		cautions: ['Passwords and key values are never logged. Treat addresses as personal data when moving the log elsewhere.'],
	},
};
