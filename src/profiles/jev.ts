import type { InspectionState } from '@/types/inspection'

/**
 * 検査ごとに Jev へ何をどう聞くか。
 *
 * 公式の指針（docs.typesafe.ai/model-jaggedness, /primitives）に合わせている:
 *  - 計算・計数はコードで済ませ、数値は「許容範囲を少し超えている」のような言葉にして渡す
 *  - 質問は字義どおりに読まれるので、選択肢ごとに当てはまる条件を書く
 *  - 質問の文面は英語（公式の例に合わせる。画面に出す言葉は日本語のまま）
 */
export interface JevPhotoQuestion {
  /** 枠線で示す範囲（物体の枠に対する割合 [x, y, 幅, 高さ]）。省略時は物体全体 */
  region?: [number, number, number, number]
  /** 何を見て、どの状態かを選ばせるか */
  instructions: string
  in_place: string
  misplaced: string
  missing: string
  cannot_tell: string
  /** 判断できるだけ写っているか（はい / いいえ） */
  visible: string
}

export interface JevProfile {
  /**
   * always  … 全件を Jev に聞く
   * unclear … 計算だけで明らかな対象はコードで決め、迷う対象だけ聞く
   */
  ask: 'always' | 'unclear'
  /** 検査の目的（state に入れる） */
  purpose: string
  action: string
  options: { PASS: string; RECHECK: string; REJECT: string; HUMAN_REVIEW: string }
  /** 悪さの 5 段階（A → E） */
  levels: [string, string, string, string, string]
  /** 計算済みの読みを、言葉にした観察に変える */
  observe: (s: InspectionState) => Record<string, string>
  /** 切り抜き画像を見せて判断させる（注入値は使わない） */
  photo?: JevPhotoQuestion
}

const bucket = (v: number, steps: ReadonlyArray<readonly [number, string]>, last: string) => steps.find(([t]) => v < t)?.[1] ?? last

const clarity = (v: number) => bucket(v, [[0.35, 'very unclear'], [0.6, 'partly unclear'], [0.8, 'mostly clear']], 'clear')

/** 連続量の計測を言葉にする */
const measured = (s: InspectionState, name: string, low: string, high: string): Record<string, string> => {
  const m = s.measurement
  if (!m) return { [name]: 'not measured' }
  const dev = (m.value - m.target) / Math.max(1e-6, m.tolerance)
  const side = dev < 0 ? low : high
  const where = bucket(Math.abs(dev), [
    [0.5, 'close to the target'],
    [1, `inside the allowed range, but near the ${side} limit`],
    [1.6, `slightly outside the allowed range on the ${side} side`],
    [2.4, `clearly outside the allowed range on the ${side} side`],
  ], `far outside the allowed range on the ${side} side`)
  return { [name]: where, measurement_quality: clarity(m.confidence) }
}

const STANDARD = {
  PASS: 'The observation shows the item is acceptable, and nothing in it is doubtful.',
  RECHECK: 'The observation is borderline or unsteady, and one more measurement could settle it.',
  HUMAN_REVIEW: 'The observation is borderline or doubtful, and a person should look at the item before anything is done.',
  REJECT: 'The observation shows the item is clearly unacceptable.',
}

const presence = (what: string): JevProfile['levels'] => [
  `The ${what} is in place and looks normal.`,
  `The ${what} is in place, with a small imperfection.`,
  `The ${what} is present but may not be placed correctly.`,
  `It is doubtful whether the ${what} is there.`,
  `The ${what} is missing.`,
]

const photoProfile = (purpose: string, what: string, photo: JevPhotoQuestion): JevProfile => ({
  ask: 'always',
  purpose,
  action: 'What should happen to the item in `observation`?',
  options: STANDARD,
  levels: presence(what),
  observe: () => ({}),
  photo,
})

export const JEV_PROFILES: Record<string, JevProfile> = {
  'bottle-cap': photoProfile('Check that every bottle on a filling line has a cap.', 'cap', {
    // 瓶が密集しているので、枠全体だと隣のキャップが入る。口まわりだけを示す
    region: [0.05, -0.08, 1.1, 0.5],
    instructions: 'The magenta outline in `photo` marks the top of one bottle. What is the condition of the cap there? If other bottles are partly inside the outline, judge the one that fills most of it.',
    in_place: 'A cap covers the top of the outlined bottle.',
    misplaced: 'A cap is on the outlined bottle, but it is visibly tilted, loose or damaged.',
    missing: 'The top of the outlined bottle is visible and has no cap on it.',
    cannot_tell: 'The top of the outlined bottle is hidden, cut off or too blurred to judge.',
    visible: 'Is the top of the bottle marked by the magenta outline in `photo` visible clearly enough to see whether it has a cap?',
  }),
  'parcel-label': photoProfile('Check that every parcel on a conveyor has a shipping label.', 'shipping label', {
    instructions: 'Look only at the parcel inside the magenta outline in `photo`. What is the condition of its shipping label?',
    in_place: 'A printed shipping label is stuck on a visible side of the outlined parcel.',
    misplaced: 'There is a label on the outlined parcel, but it is torn, folded over an edge or peeling off.',
    missing: 'The visible sides of the outlined parcel are clear and carry no label.',
    cannot_tell: 'The sides that could carry a label are hidden, cut off or too blurred to judge.',
    visible: 'Are the sides of the parcel inside the magenta outline in `photo` visible clearly enough to see whether it has a label?',
  }),
  'pcb-assembly': photoProfile('Check that circuit boards at an assembly station carry their components.', 'components', {
    instructions: 'Look only at the circuit board inside the magenta outline in `photo`. What is the condition of its components?',
    in_place: 'Electronic components are mounted on the outlined board.',
    misplaced: 'Components are on the outlined board, but at least one is visibly tilted, lifted or loose.',
    missing: 'The outlined board is visible and is bare, or has an obviously empty component position.',
    cannot_tell: 'The board is hidden by hands or tools, cut off or too blurred to judge.',
    visible: 'Is the circuit board inside the magenta outline in `photo` visible clearly enough to see its components?',
  }),
  'fill-level': {
    ask: 'unclear',
    purpose: 'Check that bottles are filled to the target level.',
    action: 'What should happen to the bottle, given the fill level in `observation`?',
    options: STANDARD,
    levels: ['The fill level is on target.', 'The fill level is acceptable but near a limit.', 'The fill level is slightly outside the limits.', 'The fill level is clearly outside the limits.', 'The bottle is badly underfilled or overfilled.'],
    observe: (s) => measured(s, 'fill_level', 'low', 'high'),
  },
  'tomato-harvest': {
    ask: 'unclear',
    purpose: 'Decide which tomatoes to harvest today. Only ripe, red fruit should be picked.',
    action: 'What should happen to the tomato, given the ripeness in `observation`?',
    options: {
      PASS: 'The fruit is ripe enough to pick today.',
      RECHECK: 'The colour reading is borderline or unsteady, and one more reading could settle it.',
      HUMAN_REVIEW: 'The fruit is turning colour or the reading is doubtful, and a person should look before picking.',
      REJECT: 'The fruit is clearly unripe and should stay on the plant.',
    },
    levels: ['Fully ripe and red.', 'Nearly ripe, mostly red.', 'Turning, orange.', 'Just starting to turn, yellow or pale.', 'Unripe, green.'],
    observe: (s) => ({
      ripeness: bucket(s.measurement?.value ?? 0, [[0.2, 'green'], [0.45, 'pale green to yellow'], [0.65, 'yellow to orange'], [0.8, 'orange to red'], [0.9, 'mostly red']], 'fully red'),
      colour_reading: clarity(s.measurement?.confidence ?? 0),
    }),
  },
  'potato-count': {
    ask: 'unclear',
    purpose: 'Sort seed potatoes by size. Potatoes near the usual size are accepted.',
    action: 'What should happen to the potato, given the size in `observation`?',
    options: STANDARD,
    levels: ['Usual size.', 'Acceptable size, near a limit.', 'Slightly too small or too large.', 'Clearly too small or too large.', 'Far too small or too large.'],
    observe: (s) => measured(s, 'size', 'small', 'large'),
  },
  'road-scan': {
    ask: 'unclear',
    purpose: 'Find road damage that needs repair, from a camera on a patrol car.',
    action: 'What should happen about the damage in `observation`?',
    options: {
      PASS: 'The damage is small. Keep a record and do nothing else.',
      RECHECK: 'The size is borderline, and one more measurement could settle it.',
      HUMAN_REVIEW: 'The damage is medium-sized or doubtful, and an inspector should look at it.',
      REJECT: 'The damage is large and a repair should be requested.',
    },
    levels: ['Very small surface damage.', 'Small damage.', 'Medium damage.', 'Large damage.', 'Very large damage that is a danger to vehicles.'],
    observe: (s) => ({
      damage_size: bucket(1 - s.attributeConfidence, [[0.15, 'very small'], [0.3, 'small'], [0.55, 'medium'], [0.8, 'large']], 'very large'),
    }),
  },
  'fall-detection': {
    ask: 'always',
    purpose: 'Notice when a person in a hospital corridor has fallen, and call staff.',
    action: 'What should be done about the person in `observation`?',
    options: {
      PASS: 'The person is standing, walking or sitting normally. Do nothing.',
      RECHECK: 'The person may be falling or bending down. Keep watching for a moment and look again.',
      HUMAN_REVIEW: 'It is unclear whether the person has fallen. Ask a staff member to check the camera.',
      REJECT: 'The person has fallen and is lying on the floor. Alert staff now.',
    },
    levels: ['Normal posture and movement.', 'Unusual posture, but no sign of a fall.', 'Possible fall.', 'Probable fall.', 'The person has fallen and stays on the floor.'],
    observe: (s): Record<string, string> => {
      const f = s.scene?.features ?? {}
      return {
        posture: bucket(f.torso_angle_deg ?? 0, [[30, 'upright'], [55, 'leaning'], [70, 'tilted far over']], 'nearly horizontal'),
        hip_height: bucket(f.body_position ?? 0, [[0.1, 'normal'], [0.25, 'somewhat lowered']], 'close to the floor'),
        movement: bucket(f.motion ?? 0, [[0.15, 'almost still'], [0.6, 'moving a little']], 'moving quickly'),
        recent_events: { NORMAL: 'no sudden drop', FALLING: 'a sudden drop just now', FALLEN: 'a sudden drop, then lying still' }[s.scene?.state ?? ''] ?? 'unknown',
        time_in_this_state: bucket(s.scene?.holdSeconds ?? 0, [[0.5, 'less than half a second'], [2, 'about a second'], [10, 'several seconds']], 'more than ten seconds'),
        view_of_the_body: clarity(s.scene?.confidence ?? 0),
      }
    },
  },
  crosswalk: {
    ask: 'always',
    purpose: 'Warn when a pedestrian on a crosswalk is in danger from a vehicle.',
    action: 'What should be done about the pedestrian in `observation`?',
    options: {
      PASS: 'The pedestrian is not in danger. Do nothing.',
      RECHECK: 'A vehicle is near but not yet a danger. Keep watching and look again.',
      HUMAN_REVIEW: 'It is unclear whether the pedestrian is in danger. Ask an operator to check the camera.',
      REJECT: 'A vehicle is about to reach the pedestrian on the crosswalk. Raise the alarm now.',
    },
    levels: ['No vehicle is near the pedestrian.', 'Vehicles are near but not approaching.', 'A vehicle is approaching, with time to spare.', 'A vehicle is approaching and is close.', 'A vehicle is about to reach the pedestrian.'],
    observe: (s): Record<string, string> => {
      const f = s.scene?.features ?? {}
      const n = f.approaching_vehicles ?? 0
      return {
        pedestrian_position: ['on the pavement', 'waiting at the kerb', 'on the road near the crosswalk', 'on the crosswalk'][f.zone ?? 0] ?? 'unknown',
        approaching_vehicles: n === 0 ? 'none' : n === 1 ? 'one' : 'more than one',
        nearest_vehicle_arrives: n === 0 ? 'no vehicle is approaching' : bucket(f.min_time_to_arrival ?? 99, [[0.5, 'almost immediately'], [1, 'in less than a second'], [2, 'in one to two seconds']], 'in more than two seconds'),
        pedestrian_movement: (f.walk_speed ?? 0) < 0.02 ? 'standing still' : 'walking',
        view_of_the_scene: clarity(s.scene?.confidence ?? 0),
      }
    },
  },
}
