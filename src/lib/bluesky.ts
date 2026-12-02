import * as bsky from '@atproto/api'
import trim from 'lodash/trim'
import { dedent } from './utils'

const { BskyAgent, RichText } = bsky

async function getAgent() {
  const agent = new BskyAgent({ service: 'https://bsky.social' })
  await agent.login({
    identifier: process.env.BLUESKY_USERNAME!,
    password: process.env.BLUESKY_PASSWORD!,
  })

  return agent
}

async function sendPost(
  text: string,
  // createdAt must be an ISO 8601 string: the lexicon rejects a Date
  extra?: Partial<bsky.AppBskyFeedPost.Record>
): Promise<{ uri: string; cid: string }> {
  const agent = await getAgent()
  const richText = new RichText({
    text: dedent(trim(text, ' \n')),
  })
  await richText.detectFacets(agent)

  return agent.post({
    ...extra,
    text: richText.text,
    facets: richText.facets,
  })
}

async function uploadImage(image: Buffer, encoding: string) {
  const agent = await getAgent()
  return agent.uploadBlob(new Uint8Array(image), {
    encoding: encoding,
  })
}

const api = { getAgent, sendPost, uploadImage }

export default api
