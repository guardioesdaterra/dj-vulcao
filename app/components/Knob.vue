<script setup>
const p=defineProps({modelValue:Number,min:{type:Number,default:-24},max:{type:Number,default:12},step:{type:Number,default:1},label:String,accent:{type:String,default:'#aaa'}})
const emit=defineEmits(['update:modelValue'])
const angle=computed(()=>-135+(p.modelValue-p.min)/(p.max-p.min)*270)
</script>
<template><label class="knob" :title="`${label}: ${modelValue}`" :style="{'--angle':angle+'deg','--accent':accent}"><span aria-hidden="true"/><input :aria-label="label" type="range" :min="min" :max="max" :step="step" :value="modelValue" @input="emit('update:modelValue',+($event.target.value))"></label></template>
