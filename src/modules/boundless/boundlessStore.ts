import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { useStore } from '../../store/useStore'
import { useTopicRegistry } from '../../store/topicRegistry'
import { hierarchyData } from '../../store/entityRegistry'
import { findNodeAndPath } from '../../utils/treeUtils'
import type { TopicTaggedSource, TopicHighlightedEntity } from '../../types/topic'
import type { WholeBook, TextbookBundle, TextbookPassage } from '../../types/textbook'

interface BoundlessState {
  book: WholeBook | null
  bundle: TextbookBundle | null
  status: 'idle' | 'loading' | 'ready' | 'error'
  activeChapterNumber: number
  activeSectionNumber: string
  activePassageId: string | null
  activeReflexArcId: string | null

  load: () => Promise<void>
  setActiveChapter: (chapterNumber: number) => void
  setActiveSection: (sectionNumber: string) => void
  selectPassage: (passageId: string | null, update3DHighlights?: boolean) => void
  selectReflexArc: (reflexArcId: string | null) => void
  findPassageForEntity: (entityId: string | null) => TextbookPassage | null
  hasPassage: (entityId: string | null) => boolean
}

export const useBoundlessStore = create<BoundlessState>()(
  persist(
    (set, get) => ({
      book: null,
      bundle: null,
      status: 'idle',
      activeChapterNumber: 18,
      activeSectionNumber: '18.3',
      activePassageId: null,
      activeReflexArcId: null,

      load: async () => {
        if (get().status === 'ready' || get().status === 'loading') return
        set({ status: 'loading' })
        try {
          const res = await fetch('/data/textbooks/boundless_ap/book.json')
          if (!res.ok) throw new Error(`HTTP ${res.status} loading Boundless book.json`)
          const book: WholeBook = await res.json()
          const sec183 = book.linkedSections?.['18.3'] || null

          set({
            book,
            bundle: sec183,
            status: 'ready',
            activeChapterNumber: 18,
            activeSectionNumber: '18.3',
            activePassageId: sec183?.passages[0]?.id || null,
            activeReflexArcId: sec183?.reflexArcs[0]?.id || null
          })

          if (book.linkedSections) {
            for (const sectionBundle of Object.values(book.linkedSections)) {
              // Register Boundless into the domain-blind topic registry
              const source: TopicTaggedSource = {
                id: sectionBundle.id,
                title: `${book.title}: §${sectionBundle.section} ${sectionBundle.sectionTitle}`,
                authors: book.authors,
                year: book.year,
                kind: 'textbook',
                url: sectionBundle.sourceUrl,
                license: book.license,
                topics: sectionBundle.topics,
                topicIds: sectionBundle.topicIds,
                excerpt: sectionBundle.passages[0]?.text?.slice(0, 220)
              }
              useTopicRegistry.getState().registerSource(source, 'boundless')

              // Register structure associations from Boundless passages
              const associations: TopicHighlightedEntity[] = []
              for (const passage of sectionBundle.passages) {
                for (const mention of passage.structuresMentioned) {
                  associations.push({
                    entityId: mention.entityId,
                    entityName: mention.entityName,
                    role: mention.role,
                    why: `Mentioned in Boundless §${sectionBundle.section}: "${passage.fragment || passage.text.slice(0, 160)}"`,
                    sources: [sectionBundle.id],
                    sourceTitles: [`Boundless A&P §${sectionBundle.section}`]
                  })
                }
              }

              if (associations.length > 0 && sectionBundle.topics[0]) {
                useTopicRegistry.getState().registerEntityAssociations(sectionBundle.topics[0], associations, 'boundless')
              }
            }
          }
        } catch (err) {
          console.error('Failed to load Boundless textbook bundle:', err)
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

      findPassageForEntity: (entityId) => {
        if (!entityId) return null
        const { bundle, book } = get()
        const passages =
          bundle?.passages || Object.values(book?.linkedSections || {}).flatMap(b => b.passages)
        if (passages.length === 0) return null

        const cleanId = entityId.trim().toLowerCase()
        const nodeStructure = findNodeAndPath(hierarchyData, entityId)?.node?.structure as string | undefined
        const cleanStructure = nodeStructure ? nodeStructure.toLowerCase() : null

        // 1. Direct entityId or structure key match with primary relevance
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

        // 3. Substring match
        for (const passage of passages) {
          const mention = passage.structuresMentioned.find(
            m => cleanId.includes(m.entityId.toLowerCase()) || m.entityId.toLowerCase().includes(cleanId)
          )
          if (mention) return passage
        }

        return null
      },

      hasPassage: (entityId) => {
        return Boolean(get().findPassageForEntity(entityId))
      }
    }),
    {
      name: '3dns-boundless-state',
      partialize: (state) => ({
        activeChapterNumber: state.activeChapterNumber,
        activeSectionNumber: state.activeSectionNumber
      })
    }
  )
)
