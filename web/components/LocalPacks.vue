<script setup>
import { nextTick, onBeforeUnmount, ref, shallowRef } from 'vue'
import { importLocalPack, localPacks, removeLocalPack } from '../session/local-packs.js'
import { game, runSettings } from '../session/game.js'
import IconButton from './IconButton.vue'

const props = defineProps({ manifest: Array, dirty: Boolean })
const emit = defineEmits(['imported'])
const picker = ref(null)
const dialog = ref(null)
const request = shallowRef(null)
const rows = shallowRef(localPacks())
const busy = ref(false)
const notice = ref('')
const error = ref('')
let answer
let disposed = false

const decide = approved => {
  dialog.value?.close()
  answer?.(approved)
  answer = null
  request.value = null
}
onBeforeUnmount(() => {
  disposed = true
  decide(false)
})

const choose = async () => {
  const file = picker.value.files[0]
  picker.value.value = ''
  if (!file || busy.value) return
  busy.value = true
  error.value = notice.value = ''
  let cancelled = false
  try {
    const json = await file.text()
    if (disposed) return
    const result = await importLocalPack(json, async info => {
      request.value = info
      await nextTick()
      if (disposed) return false
      dialog.value.showModal()
      const ok = await new Promise(resolve => { answer = resolve })
      cancelled = !ok
      return ok
    })
    rows.value = localPacks()
    emit('imported')
    notice.value = result.saved
      ? `已导入 ${result.id}，请在下方勾选并确认保存。`
      : `已导入 ${result.id}，存储不可用，仅本次打开有效。`
  } catch (err) {
    if (cancelled) notice.value = '已取消，未导入。'
    else error.value = err.message || String(err)
  } finally {
    busy.value = false
  }
}

const remove = id => {
  error.value = notice.value = ''
  if (props.manifest.includes(id) || runSettings().manifest.includes(id)) {
    error.value = '请先取消勾选此包并确认保存，再移除。'
    return
  }
  if (props.dirty || game.screen === 'game') {
    error.value = '移除需要刷新页面，请先保存或撤销设置并回到标题页。'
    return
  }
  if (!window.confirm(`移除本地内容包 ${id} 和对此版本的授权，并刷新页面？使用此包的存档可能无法读取。`)) return
  try {
    removeLocalPack(id)
    window.location.reload()
  } catch (err) {
    error.value = err.message
  }
}
</script>

<template>
  <section class="local-packs" aria-label="本地内容包">
    <input ref="picker" type="file" hidden accept=".json,application/json" @change="choose">
    <IconButton label="导入 JSON 内容包" :disabled="busy" @click="picker.click()" />
    <div v-for="row in rows" :key="row.id" class="local-row">
      <div>
        <strong>{{ row.id }}</strong>
        <span v-if="row.error" class="run-error">未加载：{{ row.error }}</span>
        <small v-else class="run-hint">{{ row.digest ? `已授权 · ${row.digest.slice(0, 12)}…` : '已保存在本机' }}</small>
      </div>
      <IconButton label="移除" variant="ghost" :disabled="busy" @click="remove(row.id)" />
    </div>
    <p v-if="notice" class="run-hint" role="status">{{ notice }}</p>
    <p v-if="error" class="run-error" role="alert">{{ error }}</p>
    <dialog ref="dialog" aria-label="确认运行内容包脚本" @keydown.stop @cancel.prevent="decide(false)">
      <section v-if="request" class="review">
        <h3>确认运行 JavaScript？</h3>
        <p class="run-error">这不是沙箱。启用或预览时，脚本可访问页面、存档和网络。只批准你信任并已核对的代码。此授权保存在本机，刷新后仍有效。</p>
        <div class="source" tabindex="0" role="region" aria-label="工厂源码和参数规则">
          <p>内容包：<bdi>{{ request.id }}</bdi></p>
          <p>声明来源（未验证）：<bdi>{{ request.signatureSource || '未提供' }}</bdi></p>
          <p>SHA-256：{{ request.digest }}</p>
          <article v-for="(factory, name) in request.hookFactory" :key="name">
            <strong><bdi>{{ name }}</bdi></strong>
            <pre>rules: {{ JSON.stringify(factory.rules ?? {}, null, 2) }}</pre>
            <pre>{{ factory.handler }}</pre>
          </article>
        </div>
        <footer>
          <button type="button" class="item-action" autofocus @click="decide(false)">取消</button>
          <button type="button" class="item-action danger" @click="decide(true)">信任并导入</button>
        </footer>
      </section>
    </dialog>
  </section>
</template>

<style scoped>
.local-packs, .review { display: grid; gap: 8px; min-width: 0; }
.local-row, footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.local-row > div { min-width: 0; }
.local-row button { flex: none; }
dialog { width: min(590px, 94vw); padding: 0; margin: auto; background: var(--panel); color: var(--ink); border: 2px solid var(--gold-deep); }
dialog::backdrop { background: #080906ce; }
.review { padding: 14px; max-height: 88dvh; grid-template: auto auto minmax(72px, 1fr) auto / minmax(0, 1fr); }
.review h3, article strong { color: var(--gold-hi); }
.review :is(h3, p, pre) { margin: 0; }
.source { overflow: auto; background: var(--panel-3); padding: 10px; user-select: text; font-size: 14px; }
article { border-top: 1px solid var(--line); margin-top: 8px; padding-top: 8px; }
pre { white-space: pre-wrap; font: 14px/1.5 monospace; overflow-wrap: anywhere; }
footer button { min-height: 44px; }
</style>
