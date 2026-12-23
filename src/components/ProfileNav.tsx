import { PROFILES, PROFILE_ORDER } from '@/profiles'
import { SCENARIOS, SCENARIO_ORDER, scenarioApplies, scenarioText } from '@/data/scenarios'
import { getController } from '@/services/inspectionController'
import { useInspectionStore } from '@/services/inspectionStore'
import type { InspectionProfile, ScenarioId } from '@/types/inspection'
import { Panel } from './Panel'

const CATEGORIES: InspectionProfile['category'][] = ['製造ライン', '農産物', '安全・インフラ']

/** 検査の選択（広い画面は一覧、狭い画面は選択欄） */
export function ProfileNav() {
  const profile = useInspectionStore((s) => s.profile)
  const scenario = useInspectionStore((s) => s.scenario)
  const controller = getController()
  const scenarios = SCENARIO_ORDER.filter((id) => scenarioApplies(profile, id))
  return (
    <>
      <div className="grid grid-cols-2 gap-2 lg:hidden">
        <label className="flex flex-col gap-1 text-[12px] text-ink-2">
          検査
          <select id="profile-select" className="field w-full" value={profile.id} onChange={(e) => controller.selectProfile(e.target.value)}>
            {CATEGORIES.map((c) => (
              <optgroup key={c} label={c}>
                {PROFILE_ORDER.filter((id) => PROFILES[id].category === c).map((id) => (
                  <option key={id} value={id}>{PROFILES[id].name}</option>
                ))}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-[12px] text-ink-2">
          条件
          <select id="scenario-select" className="field w-full" value={scenario} onChange={(e) => controller.selectScenario(e.target.value as ScenarioId)}>
            {scenarios.map((id) => (
              <option key={id} value={id}>{scenarioText(SCENARIOS[id].name, profile)}</option>
            ))}
          </select>
        </label>
      </div>

      <nav className="panel hidden shrink-0 flex-col py-1.5 lg:flex" aria-label="検査の種類">
        {CATEGORIES.map((c) => (
          <div key={c} className="pb-1">
            <div className="label px-3 pt-1.5 pb-1">{c}</div>
            {PROFILE_ORDER.filter((id) => PROFILES[id].category === c).map((id) => {
              const active = id === profile.id
              return (
                <button
                  key={id}
                  aria-current={active}
                  onClick={() => controller.selectProfile(id)}
                  className={`block w-full px-3 py-[5px] text-left text-[13px] ${active ? 'bg-cyan/15 font-semibold text-cyan' : 'text-ink-2 hover:bg-panel-2 hover:text-ink'}`}
                >
                  {PROFILES[id].name}
                </button>
              )
            })}
          </div>
        ))}
      </nav>

      <Panel title="デモの条件" className="!hidden shrink-0 lg:!flex" bodyClassName="py-1.5">
        {scenarios.map((id) => {
          const active = id === scenario
          return (
            <button
              key={id}
              aria-pressed={active}
              onClick={() => controller.selectScenario(id)}
              className={`block w-full px-3 py-[4px] text-left text-[12.5px] ${active ? 'bg-cyan/15 font-semibold text-cyan' : 'text-ink-2 hover:bg-panel-2 hover:text-ink'}`}
            >
              {scenarioText(SCENARIOS[id].name, profile)}
            </button>
          )
        })}
        <p className="mt-1.5 border-t border-border-2 px-3 pt-2 text-[11.5px] leading-relaxed text-ink-3">
          {profile.truthSource === 'none' && scenario === 'normal' ? (profile.photoJudged ? '切り抜き画像を Jev に見せて判定します。良否の注入はありません。' : '映像から算出した値をそのまま判定します。良否の注入はありません。') : scenarioText(SCENARIOS[scenario].description, profile)}
        </p>
      </Panel>
    </>
  )
}
