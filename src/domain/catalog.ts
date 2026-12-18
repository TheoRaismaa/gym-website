import type { EquipmentId, MuscleId } from './muscles';
import type { Exercise } from './types';

/**
 * Built-in exercises. They ship with the app, so they work offline.
 * Ids are permanent: logged sets refer to them, so never rename or reuse one.
 */
const ex = (
  id: string,
  name: string,
  equipment: EquipmentId,
  primary: MuscleId[],
  secondary: MuscleId[],
  instructions: string[],
  extra: Partial<Pick<Exercise, 'tracking' | 'loadType'>> = {},
): Exercise => ({ id, name, equipment, primary, secondary, instructions, tracking: 'reps', loadType: 'external', ...extra });

export const CATALOG: Exercise[] = [
  // Back
  ex('straight-arm-pulldown', 'Straight-arm pulldown', 'cable', ['lats'], ['triceps', 'abs'], [
    'Face a high pulley with a straight bar or rope. Step back and lean forward slightly from the hips.',
    'Keep a small, fixed bend in your elbows and sweep the bar down to your thighs.',
    'Return slowly until you feel a stretch along your sides. Keep your torso still.',
  ]),
  ex('lat-pulldown', 'Lat pulldown', 'cable', ['lats'], ['upperBack', 'biceps', 'forearms'], [
    'Lock your thighs under the pads and grip the bar a little wider than your shoulders.',
    'Pull your elbows down and slightly back until the bar reaches your upper chest.',
    'Let the bar rise under control until your arms are straight.',
  ]),
  ex('seated-cable-row', 'Seated cable row', 'cable', ['upperBack', 'lats'], ['rearDelts', 'biceps', 'forearms'], [
    'Sit tall with your knees slightly bent and hold the handle with straight arms.',
    'Pull the handle to your stomach and squeeze your shoulder blades together.',
    'Reach forward slowly without rounding your lower back.',
  ]),
  ex('pull-up', 'Pull-up', 'bodyweight', ['lats'], ['upperBack', 'biceps', 'forearms', 'abs'], [
    'Hang from a bar with your palms facing away, hands just outside shoulder width.',
    'Pull your elbows towards your ribs until your chin passes the bar.',
    'Lower yourself under control until your arms are straight.',
  ], { loadType: 'bodyweight' }),
  ex('face-pull', 'Face pull', 'cable', ['rearDelts', 'upperBack'], ['traps'], [
    'Set a rope at about face height and hold it with your thumbs towards you.',
    'Pull the rope towards your forehead, spreading the ends apart with your elbows high.',
    'Pause briefly, then straighten your arms slowly.',
  ]),
  ex('dumbbell-shrug', 'Dumbbell shrug', 'dumbbell', ['traps'], ['forearms'], [
    'Stand tall with a dumbbell in each hand at your sides.',
    'Lift your shoulders straight up towards your ears without bending your arms.',
    'Pause at the top, then lower slowly.',
  ]),
  ex('back-extension', 'Back extension', 'bodyweight', ['lowerBack'], ['glutes', 'hamstrings'], [
    'Set the pad just below your hip bones and secure your feet.',
    'Hinge forward with a flat back until you feel a stretch in your hamstrings.',
    'Rise until your body is in a straight line. Do not arch past it.',
  ], { loadType: 'bodyweight' }),

  // Legs and glutes
  ex('linear-leg-press', 'Linear leg press', 'machine', ['quads', 'glutes'], ['hamstrings', 'adductors'], [
    'Place your feet about shoulder width apart in the middle of the platform and release the safety stops.',
    'Lower the sled until your knees are bent to about 90 degrees, keeping your lower back on the pad.',
    'Push through your whole foot. Stop just before your knees lock.',
  ]),
  ex('standing-calf-raise', 'Standing calf raise', 'machine', ['calves'], [], [
    'Put the balls of your feet on the step with your shoulders under the pads.',
    'Lower your heels until you feel a full stretch, and pause.',
    'Rise as high as you can, hold for a moment, then lower slowly.',
  ]),
  ex('hip-thrust', 'Hip thrust', 'barbell', ['glutes'], ['hamstrings', 'quads'], [
    'Rest your upper back on a bench with a padded bar across your hips and your feet flat.',
    'Tuck your chin and drive your hips up until your torso is level. Your shins should be vertical.',
    'Squeeze your glutes at the top, then lower under control without arching your back.',
  ]),
  ex('leg-extension', 'Leg extension', 'machine', ['quads'], [], [
    'Line your knees up with the machine pivot and put the pad just above your ankles.',
    'Straighten your legs fully and pause.',
    'Lower slowly, keeping your hips on the seat.',
  ]),
  ex('prone-leg-curl', 'Prone leg curl', 'machine', ['hamstrings'], ['calves'], [
    'Lie face down with your knees just past the edge of the bench and the pad above your heels.',
    'Curl your heels towards your glutes without lifting your hips.',
    'Lower slowly until your legs are almost straight.',
  ]),
  ex('romanian-deadlift', 'Romanian deadlift', 'barbell', ['hamstrings', 'glutes'], ['lowerBack', 'forearms'], [
    'Stand holding the bar at your thighs with your knees slightly bent.',
    'Push your hips back and slide the bar down your legs with a flat back.',
    'When your hamstrings are fully stretched, drive your hips forward to stand up.',
  ]),
  ex('back-squat', 'Back squat', 'barbell', ['quads', 'glutes'], ['adductors', 'lowerBack', 'hamstrings'], [
    'Rest the bar on your upper back, brace your torso and stand with feet about shoulder width apart.',
    'Sit down between your hips, with your knees following your toes, as deep as you can control.',
    'Drive up through your whole foot. Use safety bars in the rack.',
  ]),
  ex('bulgarian-split-squat', 'Bulgarian split squat', 'dumbbell', ['quads', 'glutes'], ['hamstrings', 'adductors'], [
    'Stand in front of a bench with your back foot resting on it and a dumbbell in each hand.',
    'Lower straight down until your front thigh is about level.',
    'Push through your front foot to stand. Finish one side, then switch.',
  ]),
  ex('hip-adduction', 'Hip adduction', 'machine', ['adductors'], [], [
    'Sit upright with the pads against the inside of your thighs.',
    'Squeeze your legs together smoothly and pause.',
    'Let them open slowly to a comfortable stretch.',
  ]),
  ex('hip-abduction', 'Hip abduction', 'machine', ['abductors'], ['glutes'], [
    'Sit upright with the pads against the outside of your thighs.',
    'Push your legs apart as far as you can control and pause.',
    'Return slowly without letting the weights touch down.',
  ]),
  ex('seated-calf-raise', 'Seated calf raise', 'machine', ['calves'], [], [
    'Sit with the pad just above your knees and the balls of your feet on the step.',
    'Lower your heels to a full stretch and pause.',
    'Press up as high as you can, then lower slowly.',
  ]),

  // Chest
  ex('chest-press', 'Chest press', 'machine', ['chest'], ['frontDelts', 'triceps'], [
    'Set the seat so the handles line up with the middle of your chest.',
    'Keep your shoulder blades back and press until your arms are nearly straight.',
    'Return slowly until you feel a stretch across your chest.',
  ]),
  ex('pec-fly', 'Pec fly', 'machine', ['chest'], ['frontDelts'], [
    'Set the seat so your hands are level with your chest, and keep a slight bend in your elbows.',
    'Bring the handles together in a wide arc and squeeze your chest.',
    'Open slowly to a comfortable stretch.',
  ]),
  ex('bench-press', 'Bench press', 'barbell', ['chest'], ['frontDelts', 'triceps'], [
    'Lie with your eyes under the bar, feet flat and shoulder blades pulled together.',
    'Lower the bar to your mid chest with your elbows at roughly 45 to 70 degrees from your sides.',
    'Press up until your arms are straight. Use safety bars or a spotter for heavy sets.',
  ]),
  ex('incline-dumbbell-press', 'Incline dumbbell press', 'dumbbell', ['chest', 'frontDelts'], ['triceps'], [
    'Set the bench to about 30 degrees and hold the dumbbells at the sides of your upper chest.',
    'Press up and slightly inwards until your arms are nearly straight.',
    'Lower slowly until you feel a stretch in your upper chest.',
  ]),
  ex('push-up', 'Push-up', 'bodyweight', ['chest'], ['frontDelts', 'triceps', 'abs'], [
    'Place your hands just outside shoulder width and make a straight line from head to heels.',
    'Lower your chest to just above the floor.',
    'Push back up without letting your hips sag.',
  ], { loadType: 'bodyweight' }),

  // Shoulders
  ex('shoulder-press', 'Shoulder press', 'machine', ['frontDelts'], ['sideDelts', 'triceps'], [
    'Set the seat so the handles start at about shoulder height.',
    'Press overhead until your arms are nearly straight, keeping your back against the pad.',
    'Lower slowly to shoulder height.',
  ]),
  ex('reverse-pec-fly', 'Reverse pec fly', 'machine', ['rearDelts'], ['upperBack', 'traps'], [
    'Sit facing the pad with the handles at shoulder height.',
    'Open your arms in a wide arc with a slight bend in your elbows.',
    'Pause when your arms are in line with your body, then return slowly.',
  ]),
  ex('cable-lateral-raise', 'Cable lateral raise', 'cable', ['sideDelts'], ['traps'], [
    'Stand side-on to a low pulley and hold the handle in the hand farthest from it.',
    'Raise your arm out to the side until it reaches shoulder height, leading with your elbow.',
    'Lower slowly. Finish one side, then switch.',
  ]),

  // Biceps and forearms
  ex('preacher-curl', 'Preacher curl', 'machine', ['biceps'], ['forearms'], [
    'Set the seat so your upper arms lie flat on the pad.',
    'Curl the handles up without lifting your elbows.',
    'Lower slowly until your arms are almost straight.',
  ]),
  ex('standing-dumbbell-curl', 'Standing dumbbell curl', 'dumbbell', ['biceps'], ['forearms'], [
    'Stand tall with a dumbbell in each hand and your palms facing forward.',
    'Curl the weights up while keeping your elbows by your sides.',
    'Lower slowly to straight arms. Do not swing your back.',
  ]),
  ex('hammer-curl', 'Hammer curl', 'dumbbell', ['biceps', 'forearms'], [], [
    'Stand with a dumbbell in each hand and your palms facing each other.',
    'Curl up without turning your wrists.',
    'Lower slowly with your elbows by your sides.',
  ]),

  // Triceps
  ex('skull-crusher', 'Skull crusher', 'barbell', ['triceps'], ['forearms'], [
    'Lie on a bench holding an EZ bar above your shoulders with straight arms.',
    'Bend only your elbows and lower the bar towards your forehead or just behind it.',
    'Straighten your arms without letting your elbows flare out.',
  ]),
  ex('rope-pushdown', 'Rope pushdown', 'cable', ['triceps'], ['forearms'], [
    'Hold a rope on a high pulley with your elbows tucked into your sides.',
    'Push down until your arms are straight, spreading the rope slightly at the bottom.',
    'Let your forearms rise slowly while your upper arms stay still.',
  ]),
  ex('overhead-triceps-extension', 'Overhead triceps extension', 'cable', ['triceps'], [], [
    'Face away from the pulley holding a rope behind your head with your elbows pointing forward.',
    'Straighten your arms without moving your upper arms.',
    'Bend your elbows slowly until you feel a deep stretch.',
  ]),

  // Core
  ex('cable-crunch', 'Cable crunch', 'cable', ['abs'], ['obliques'], [
    'Kneel below a high pulley and hold the rope beside your head.',
    'Curl your ribs towards your hips by rounding your upper back.',
    'Return slowly. Keep your hips still throughout.',
  ]),
  ex('hanging-knee-raise', 'Hanging knee raise', 'bodyweight', ['abs'], ['obliques', 'forearms'], [
    'Hang from a bar with straight arms.',
    'Lift your knees towards your chest and tilt your hips up at the top.',
    'Lower slowly without swinging.',
  ], { loadType: 'bodyweight' }),
  ex('cable-woodchop', 'Cable woodchop', 'cable', ['obliques'], ['abs'], [
    'Stand side-on to a pulley set at shoulder height and hold the handle with both hands.',
    'Rotate your torso to bring the handle across your body, keeping your arms almost straight.',
    'Return slowly. Finish one side, then switch.',
  ]),
  ex('plank', 'Plank', 'bodyweight', ['abs'], ['obliques', 'lowerBack'], [
    'Rest on your forearms with your elbows under your shoulders.',
    'Make a straight line from head to heels, and tighten your abs and glutes.',
    'Breathe steadily. Stop when your hips start to sag.',
  ], { tracking: 'time', loadType: 'bodyweight' }),
];

/** The exercises the starter plans are built around. */
export const CORE_IDS = [
  'straight-arm-pulldown',
  'linear-leg-press',
  'standing-calf-raise',
  'hip-thrust',
  'leg-extension',
  'prone-leg-curl',
  'chest-press',
  'pec-fly',
  'bench-press',
  'shoulder-press',
  'reverse-pec-fly',
  'cable-lateral-raise',
  'preacher-curl',
  'standing-dumbbell-curl',
  'skull-crusher',
  'rope-pushdown',
];

/** Always a search, never a guessed video address. */
export const tiktokSearchUrl = (name: string) =>
  `https://www.tiktok.com/search?q=${encodeURIComponent(`${name} exercise form`)}`;

/**
 * The same search in the TikTok app. TikTok's web search links never open the app, so this uses the app's own link type.
 * The search part isn't documented by TikTok and could stop working. Without the app, the link does nothing.
 */
export const tiktokAppSearchUrl = (name: string) =>
  `snssdk1233://search?keyword=${encodeURIComponent(`${name} exercise form`)}`;

export const webSearchUrl = (name: string) =>
  `https://www.google.com/search?q=${encodeURIComponent(`${name} exercise form`)}`;
