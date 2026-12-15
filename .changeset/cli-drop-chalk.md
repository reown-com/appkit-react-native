---
'@reown/appkit-react-native-cli': patch
---

chore: drop the `chalk` dependency

The CLI colors its tip text with an ANSI escape code instead of `chalk`, so it has no
runtime dependencies.
