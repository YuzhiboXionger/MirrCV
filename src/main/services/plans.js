import { pickRandomQuestions } from '../db/repositories/questions'
import { createPlan } from '../db/repositories/plans'

function dateKey(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/**
 * 生成复习计划：每天独立抽题并写入计划快照（题目 id）。
 * 抽不到题时直接报错，避免生成一份全是空白的计划。
 */
export function buildPlan({ name, tag, days, countPerDay }) {
  const start = new Date()
  const schedule = []

  for (let index = 0; index < days; index += 1) {
    const date = new Date(start)
    date.setDate(start.getDate() + index)

    const questions = pickRandomQuestions({ count: countPerDay, tag: tag || undefined })
    if (questions.length === 0) {
      const err = new Error('题库中没有可用题目，请先补充题目或更换标签')
      err.code = 'NO_QUESTIONS'
      throw err
    }

    schedule.push({
      date: dateKey(date),
      questionIds: questions.map((question) => question.id),
      done: false
    })
  }

  return createPlan({ name, tag: tag || null, days: schedule })
}
