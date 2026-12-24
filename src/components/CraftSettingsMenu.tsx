// Builder's settings, in the panel shared with Monitor (SettingsPanel).

import React from 'react';

import type { CraftSettings, FullSections, Saturday } from '../lib/craftSettings';
import { Row, Section, Seg, SettingsPanel, Switch } from './SettingsPanel';
import { LookRows } from './LookRows';

interface Props {
    settings: CraftSettings;
    set: (patch: Partial<CraftSettings>) => void;
    reset: () => void;
    reduceMotion: boolean;
    setReduceMotion: (on: boolean) => void;
}

export const CraftSettingsMenu: React.FC<Props> = ({ settings: st, set, reset, reduceMotion, setReduceMotion }) => (
    <SettingsPanel what="Builder" onReset={reset} sections={3}>
        <Section title="Sections" i={0}>
            <Row label="Full sections" stack>
                <Seg<FullSections> label="Full sections" value={st.full} onChange={(full) => set({ full })} options={[
                    ['show', 'Show', 'Listed like any other'],
                    ['dim', 'Dim', 'Listed, but faded'],
                    ['hide', 'Hide', 'Left out of the list (the one you picked stays)'],
                ]} />
            </Row>
            <Row label="Preview on hover">
                <Switch label="Preview on hover" on={st.preview} onChange={(preview) => set({ preview })} />
            </Row>
        </Section>
        <Section title="Calendar" i={1}>
            <Row label="Fit the day to the screen">
                <Switch label="Fit the day to the screen" on={st.fit} onChange={(fit) => set({ fit })} />
            </Row>
            <Row label="Clock" stack>
                <Seg<CraftSettings['clock']> label="Clock" value={st.clock} onChange={(clock) => set({ clock })} options={[
                    ['24', '24-hour · 14:00'],
                    ['12', '12-hour · 2 PM'],
                ]} />
            </Row>
            <Row label="Saturday" stack>
                <Seg<Saturday> label="Saturday" value={st.sat} onChange={(sat) => set({ sat })} options={[
                    ['auto', 'When needed', 'Only when a class you picked meets on Saturday'],
                    ['always', 'Always'],
                    ['never', 'Never', 'Saturday classes are listed under the calendar'],
                ]} />
            </Row>
        </Section>
        <Section title="General" i={2}>
            <Row label="Auto-update">
                <Switch label="Auto-update" on={st.auto} onChange={(auto) => set({ auto })} />
            </Row>
            <Row label="Change notices">
                <Switch label="Change notices" on={st.notices} onChange={(notices) => set({ notices })} />
            </Row>
            <Row label="Reduce motion">
                <Switch label="Reduce motion" on={reduceMotion} onChange={setReduceMotion} />
            </Row>
            <LookRows />
        </Section>
    </SettingsPanel>
);
