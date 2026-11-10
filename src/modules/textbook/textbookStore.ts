import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../../store/useStore'
import { useTopicRegistry } from '../../store/topicRegistry'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import type { TopicTaggedSource, TopicHighlightedEntity } from '../../types/topic'
import type {
  MachineCrossCheck,
  TextbookStructureMention,
  TextbookPassage,
  TextbookReflexArc,
  TextbookBundle,
  BookSection,
  BookChapter,
  BookUnit,
  WholeBook
} from '../../types/textbook'

export type {
  MachineCrossCheck,
  TextbookStructureMention,
  TextbookPassage,
  TextbookReflexArc,
  TextbookBundle,
  BookSection,
  BookChapter,
  BookUnit,
  WholeBook
}

interface TextbookState {
  book: WholeBook | null
  bundle: TextbookBundle | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  activeChapterNumber: number
  activeSectionNumber: string
  activePassageId: string | null
  activeReflexArcId: string | null
  flagFilter: 'all' | 'flagged' | 'agreed'

  load: () => Promise<void>
  setActiveChapter: (chapterNumber: number) => void
  setActiveSection: (sectionNumber: string) => void
  selectPassage: (passageId: string | null, update3DHighlights?: boolean) => void
  selectReflexArc: (reflexArcId: string | null) => void
  setFlagFilter: (filter: 'all' | 'flagged' | 'agreed') => void
  findPassageForEntity: (entityId: string | null) => TextbookPassage | null
  hasTextbookPassage: (entityId: string | null) => boolean
}

export const useTextbookStore = create<TextbookState>()(
  persist(
    (set, get) => ({
      book: null,
      bundle: null,
      status: 'idle',
      activeChapterNumber: 20,
      activeSectionNumber: '20.4',
      activePassageId: null,
      activeReflexArcId: null,
      flagFilter: 'all',

      load: async () => {
        if (get().status === 'ready' || get().status === 'loading') return
        set({ status: 'loading' })
        try {
          const res = await fetch('/data/textbooks/openstax_ap2e/book.json')
          if (!res.ok) throw new Error(`HTTP ${res.status} loading textbook book.json`)
          const book: WholeBook = await res.json()
          const sec204 = book.linkedSections?.['20.4'] || null

          set({
            book,
            bundle: sec204,
            status: 'ready',
            activeChapterNumber: 20,
            activeSectionNumber: '20.4',
            activePassageId: sec204?.passages[0]?.id || null,
            activeReflexArcId: sec204?.reflexArcs[0]?.id || null
          })

          if (book.linkedSections) {
            for (const sectionBundle of Object.values(book.linkedSections)) {
              // Register each linked section as a topic-tagged source into the global blackboard
              const openStaxSource: TopicTaggedSource = {
                id: sectionBundle.id,
                title: `OpenStax ${book.title}: Section ${sectionBundle.section} ${sectionBundle.sectionTitle}`,
                authors: book.authors,
                year: book.year,
                kind: 'textbook',
                url: sectionBundle.sourceUrl,
                license: book.license,
                topics: sectionBundle.topics,
                topicIds: sectionBundle.topicIds,
                excerpt: sectionBundle.passages[0]?.text?.slice(0, 220)
              }
              useTopicRegistry.getState().registerSource(openStaxSource, 'textbook')

              // Register structure associations from textbook passages
              const associations: TopicHighlightedEntity[] = []
              for (const passage of sectionBundle.passages) {
                for (const mention of passage.structuresMentioned) {
                  associations.push({
                    entityId: mention.entityId,
                    entityName: mention.entityName,
                    role: mention.role,
                    why: `Mentioned in OpenStax §${sectionBundle.section}: "${passage.fragment || passage.text.slice(0, 160)}"`,
                    sources: [sectionBundle.id],
                    sourceTitles: [`OpenStax A&P 2e §${sectionBundle.section}`]
                  })
                }
              }

              if (associations.length > 0 && sectionBundle.topics[0]) {
                useTopicRegistry.getState().registerEntityAssociations(sectionBundle.topics[0], associations, 'textbook')
              }
            }
          }
        } catch (err) {
          console.error('Failed to load textbook bundle:', err)
          set({ status: 'error' })
        }
      },

      setActiveChapter: (chapterNumber) => {
        const { book } = get()
        if (!book) return
        const unit = book.units.find(u => u.chapters.some(c => c.number === chapterNumber))
        const chapter = unit?.chapters.find(c => c.number === chapterNumber)
        if (chapter && chapter.sections[0]) {
          get().setActiveSection(chapter.sections[0].number)
        } else {
          set({ activeChapterNumber: chapterNumber })
        }
      },

      setActiveSection: (sectionNumber) => {
        const { book } = get()
        if (!book) return

        let targetChapter = get().activeChapterNumber
        for (const u of book.units) {
          for (const c of u.chapters) {
            if (c.sections.some(s => s.number === sectionNumber)) {
              targetChapter = c.number
              break
            }
          }
        }

        const linkedBundle = book.linkedSections?.[sectionNumber] || null

        set({
          activeChapterNumber: targetChapter,
          activeSectionNumber: sectionNumber,
          bundle: linkedBundle,
          activePassageId: linkedBundle?.passages[0]?.id || null,
          activeReflexArcId: linkedBundle?.reflexArcs[0]?.id || null
        })

        if (linkedBundle?.passages[0]) {
          const entityIds = linkedBundle.passages[0].structuresMentioned.map(m => m.entityId)
          useStore.getState().setMarkedEntityIds(entityIds)
        } else {
          useStore.getState().setMarkedEntityIds([])
        }
      },

      selectPassage: (passageId, update3DHighlights = true) => {
        set({ activePassageId: passageId })
        if (!passageId || !update3DHighlights) return

        const { bundle } = get()
        const passage = bundle?.passages.find(p => p.id === passageId)
        if (passage && passage.structuresMentioned.length > 0) {
          const entityIds = passage.structuresMentioned.map(m => m.entityId)
          useStore.getState().setMarkedEntityIds(entityIds)
        }
      },

      selectReflexArc: (reflexArcId) => {
        set({ activeReflexArcId: reflexArcId })
        if (!reflexArcId) return

        const { bundle } = get()
        const arc = bundle?.reflexArcs.find(a => a.id === reflexArcId)
        if (arc) {
          const allEntities = Array.from(
            new Set([...arc.sensors, ...arc.afferent, ...arc.integrator, ...arc.efferent, ...arc.effectors])
          )
          useStore.getState().setMarkedEntityIds(allEntities)
        }
      },

      setFlagFilter: (flagFilter) => {
        set({ flagFilter })
      },

      findPassageForEntity: (entityId) => {
        if (!entityId) return null
        const { bundle, book } = get()
        const passages =
          bundle?.passages || Object.values(book?.linkedSections || {}).flatMap(b => b.passages)
        if (passages.length === 0) return null

        const cleanId = entityId.trim().toLowerCase()
        const nodeStructure = findNodeAndPath(hierarchyData, entityId)?.node?.structure as string | undefined
        const cleanStructure = nodeStructure ? nodeStructure.toLowerCase() : null

        // 1. Direct entityId or structure key match with primary relevance first
        for (const passage of passages) {
          const mention = passage.structuresMentioned.find(
            m => (m.entityId.toLowerCase() === cleanId || (cleanStructure && m.canonicalKey?.toLowerCase() === cleanStructure)) && m.relevance === 'primary'
          )
          if (mention) return passage
        }

        // 2. Direct entityId or structure key match any relevance
        for (const passage of passages) {
          const mention = passage.structuresMentioned.find(
            m => m.entityId.toLowerCase() === cleanId || (cleanStructure && m.canonicalKey?.toLowerCase() === cleanStructure)
          )
          if (mention) return passage
        }

        // 3. Substring match (e.g. "carotid" in carotid sinus passage, "internal carotid" etc.)
        for (const passage of passages) {
          const mention = passage.structuresMentioned.find(
            m => cleanId.includes(m.entityId.toLowerCase()) || m.entityId.toLowerCase().includes(cleanId)
          )
          if (mention) return passage
        }

        return null
      },

      hasTextbookPassage: (entityId) => {
        return Boolean(get().findPassageForEntity(entityId))
      }
    }),
    {
      name: '3dns-textbook-state',
      partialize: (state) => ({
        flagFilter: state.flagFilter
      })
    }
  )
)
