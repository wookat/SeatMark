<script setup lang="ts">
import gonganIcon from '@/assets/gongan.png'
import { ICP_BEIAN, ICP_BEIAN_URL, POLICE_BEIAN, POLICE_BEIAN_CODE } from '@/data/site'

const policeUrl = POLICE_BEIAN_CODE
  ? `https://beian.mps.gov.cn/#/query/webSearch?code=${POLICE_BEIAN_CODE}`
  : 'https://beian.mps.gov.cn'
</script>

<template>
  <span class="inline-flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
    <a
      v-if="ICP_BEIAN"
      :href="ICP_BEIAN_URL"
      target="_blank"
      rel="noopener noreferrer"
      class="transition-opacity hover:opacity-100 opacity-85"
      lang="zh"
    >
      {{ ICP_BEIAN }}
    </a>
    <a
      v-if="POLICE_BEIAN"
      :href="policeUrl"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center gap-1 transition-opacity hover:opacity-100 opacity-85"
      lang="zh"
    >
      <img :src="gonganIcon" alt="" class="size-3.5" aria-hidden="true" />
      {{ POLICE_BEIAN }}
    </a>
  </span>
</template>
