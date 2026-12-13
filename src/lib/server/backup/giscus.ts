/* eslint-disable @typescript-eslint/no-explicit-any -- GraphQL connection payloads are validated at runtime. */
export async function exportDiscussions(input: {
  owner: string;
  repo: string;
  token: string;
  transport?: typeof fetch;
}) {
  const transport = input.transport ?? fetch;
  if (!/^[\w.-]+$/.test(input.owner) || !/^[\w.-]+$/.test(input.repo)) throw new Error('invalid repository');
  let pages = 0;
  async function query(query: string, variables: Record<string, unknown>) {
    const response = await transport('https://api.github.com/graphql', {
      method: 'POST',
      headers: { authorization: `Bearer ${input.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
      signal: AbortSignal.timeout(15000),
      redirect: 'error'
    });
    if (!response.ok) throw new Error('GitHub export failed or rate limited');
    const body = await response.json();
    if (body.errors || !body.data) throw new Error('GitHub export incomplete');
    pages++;
    return body.data;
  }
  async function collect(queryText: string, variables: Record<string, unknown>, get: (data: any) => any) {
    const nodes: any[] = [];
    let cursor: string | null = null;
    const seen = new Set<string>();
    do {
      const connection = get(await query(queryText, { ...variables, cursor }));
      if (!connection || !Array.isArray(connection.nodes) || !connection.pageInfo)
        throw new Error('missing export page');
      nodes.push(...connection.nodes);
      if (!connection.pageInfo.hasNextPage) break;
      cursor = connection.pageInfo.endCursor;
      if (!cursor || seen.has(cursor)) throw new Error('invalid export pagination');
      seen.add(cursor);
      if (seen.size > 10000) throw new Error('export page limit');
    } while (cursor !== null);
    return nodes;
  }
  const discussions = await collect(
    'query($owner:String!,$repo:String!,$cursor:String){repository(owner:$owner,name:$repo){discussions(first:100,after:$cursor){nodes{id number title body url createdAt updatedAt} pageInfo{hasNextPage endCursor}}}}',
    { owner: input.owner, repo: input.repo },
    (data) => data.repository?.discussions
  );
  for (const discussion of discussions) {
    discussion.comments = await collect(
      'query($id:ID!,$cursor:String){node(id:$id){... on Discussion{comments(first:100,after:$cursor){nodes{id body createdAt updatedAt author{login}} pageInfo{hasNextPage endCursor}}}}}',
      { id: discussion.id },
      (data) => data.node?.comments
    );
    for (const comment of discussion.comments)
      comment.replies = await collect(
        'query($id:ID!,$cursor:String){node(id:$id){... on DiscussionComment{replies(first:100,after:$cursor){nodes{id body createdAt updatedAt author{login}} pageInfo{hasNextPage endCursor}}}}}',
        { id: comment.id },
        (data) => data.node?.replies
      );
  }
  return {
    repository: `${input.owner}/${input.repo}`,
    completedAt: new Date().toISOString(),
    pages,
    complete: true,
    discussions
  };
}
