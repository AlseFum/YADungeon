<script setup>
import { ref } from 'vue'
import { KEYS, readJson, writeJson } from '../session/storage.js'

const text = defineModel({ type: String, required: true })
const presets = [
  { name: '恢复英雄', text: 'heal\nclearstatus' },
  { name: '揭示地图', text: 'reveal' },
  { name: '传送到选格', text: 'teleport $x $y' },
  { name: '选格改为水地', text: 'terrain WATER $x $y' }
]
const saved = readJson(KEYS.debugMacros)
const mine = ref(Array.isArray(saved) ? saved.filter(row => typeof row?.name === 'string' && typeof row.text === 'string') : [])
const selected = ref('')
const message = ref('')

function load() {
  text.value = selected.value.text
  message.value = ''
}
function commit(records, current, notice) {
  if (!writeJson(KEYS.debugMacros, records)) {
    message.value = '无法写入浏览器存储，记录未修改。'
    return
  }
  mine.value = records
  selected.value = current
  message.value = notice
}
function save() {
  const name = window.prompt('保存命令记录，输入名称', selected.value?.name ?? '')?.trim()
  if (!name) return
  const other = mine.value.filter(row => row.name !== name)
  if (other.length !== mine.value.length && !window.confirm(`覆盖我的记录「${name}」？`)) return
  const record = { name, text: text.value.trim() }
  commit([record, ...other], record, `已保存「${name}」`)
}
function remove() {
  const name = selected.value.name
  if (window.confirm(`删除我的记录「${name}」？`)) {
    commit(mine.value.filter(row => row.name !== name), '', '已删除记录，命令框内容保留。')
  }
}
</script>

<template>
  <div class="debug-form">
    <select v-model="selected" class="debug-select" aria-label="宏记录" @change="load">
      <option value="" disabled>宏记录</option>
      <optgroup label="自带">
        <option v-for="row in presets" :key="row.name" :value="row">{{ row.name }}</option>
      </optgroup>
      <optgroup v-if="mine.length" label="我的">
        <option v-for="row in mine" :key="row.name" :value="row">{{ row.name }}</option>
      </optgroup>
    </select>
    <button type="button" class="item-action" :disabled="!text.trim()" @click="save">保存宏</button>
    <button v-if="mine.includes(selected)" type="button" class="item-action" @click="remove">删除</button>
  </div>
  <p v-if="message" class="debug-hint" role="status">{{ message }}</p>
</template>
