# Implementation Plans (`docs/plans/`)

Store bite-sized, verifiable execution plans generated during `writing-plans` here using the naming convention:

```text
YYYY-MM-DD-<feature-name>.md
```

Every plan in this folder is automatically indexed into the Upper Room DFW Semantic Engine `docs` namespace via `npm run pinecone:sync -- --namespace=docs` and excluded from public S3/Amplify static deployments.
