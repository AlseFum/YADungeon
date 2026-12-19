<script setup>
import { vSlideSwitch } from '../components/slide-switch.js'
import { computed, useId } from 'vue'
import ContentView from './ContentView.vue'

const props = defineProps({
  def: { type: Object, required: true },
  preview: { type: Object, required: true },
  values: { type: Object, required: true },
  reason: { type: String, default: '' }
})
const emit = defineEmits(['change'])
const id = useId()
const component = computed(() => props.def.ui?.component)
const numeric = computed(() => ['integer', 'number'].includes(props.def.type))
const setValue = (next) => {
  if (!props.reason) emit('change', next)
}
const value = computed({ get: () => props.values[props.def.id], set: setValue })
const selected = computed(() => props.def.choices?.find(choice => choice.id === value.value))
const bounds = computed(() => {
  const { min, max, type } = props.def
  const unit = { integer: '整数', number: '数值', string: '字符数', multiple: '选择数' }[type]
  if (min != null && max != null) return `${unit} ${min} – ${max}`
  if (min != null) return `${unit} ≥ ${min}`
  if (max != null) return `${unit} ≤ ${max}`
  return numeric.value ? unit : ''
})
</script>

<template>
  <div class="run-option" role="group" :aria-labelledby="id + '-name'" :aria-describedby="id + '-info'">
    <div class="run-option__head">
      <label :id="id + '-name'" :for="def.ui?.view ? undefined : id">{{ def.label || def.id }}</label>
      <small v-if="bounds">{{ bounds }}</small>
      <input
        v-if="!def.ui?.view && def.type === 'boolean'" v-slide-switch
        :id="id" v-model="value" type="checkbox" :disabled="!!reason"
        :class="component === 'checkbox' ? 'run-check' : 'switch'"
        :role="component === 'checkbox' ? 'checkbox' : 'switch'"
      />
    </div>
    <div :id="id + '-info'" class="run-hint">
      <p v-if="def.description">{{ def.description }}</p>
      <p v-if="reason" class="run-lock">已锁定 · {{ reason }}</p>
    </div>

    <div v-if="def.ui?.view" :inert="!!reason" :aria-disabled="!!reason" class="run-option__view">
      <ContentView
        :view="def.ui.view"
        :context="{ option: def, value, values, options: preview.options, setValue }"
        :ui="preview.ui"
      />
    </div>
    <template v-else-if="numeric">
      <input
        v-if="['slider', 'range'].includes(component)" v-model.number="value" type="range"
        :aria-label="def.label || def.id" :min="def.min" :max="def.max" :step="def.type === 'integer' ? 1 : 'any'"
        :disabled="!!reason" class="run-range"
      />
      <input
        :id="id" v-model.number="value" type="number" class="run-input" required
        :inputmode="def.type === 'integer' ? 'numeric' : 'decimal'" :min="def.min" :max="def.max"
        :step="def.type === 'integer' ? 1 : 'any'" :disabled="!!reason"
      />
    </template>
    <textarea
      v-else-if="def.type === 'string' && component === 'textarea'"
      :id="id" v-model="value" class="run-input" rows="2" :disabled="!!reason"
    />
    <input
      v-else-if="def.type === 'string'"
      :id="id" v-model="value" class="run-input" type="text" :disabled="!!reason"
    />
    <template v-else-if="def.type === 'choice' && !['radio', 'cards', 'buttons'].includes(component)">
      <select :id="id" v-model="value" class="run-input" :disabled="!!reason">
        <option v-for="choice in def.choices" :key="choice.id" :value="choice.id">
          {{ choice.label || choice.id }}
        </option>
      </select>
      <p v-if="selected?.description" class="run-hint">{{ selected.description }}</p>
    </template>
    <div v-else-if="def.type === 'choice' || def.type === 'multiple'" class="run-choices" :class="{ 'is-grid': ['cards', 'buttons'].includes(component) }">
      <label v-for="(choice, index) in def.choices" :key="choice.id" class="run-choice">
        <input
          :id="index === 0 ? id : undefined" v-model="value" :name="id"
          :type="def.type === 'multiple' ? 'checkbox' : 'radio'" class="run-check"
          :value="choice.id" :disabled="!!reason"
        />
        <span>{{ choice.label || choice.id }}<small v-if="choice.description" class="run-hint">{{ choice.description }}</small></span>
      </label>
    </div>
  </div>
</template>
