import react from 'eslint-plugin-react'

export default [{
  files: ['app/**/*.jsx'],
  languageOptions: {parserOptions: {ecmaFeatures: {jsx: true}}},
  plugins: {react},
  rules: {'react/jsx-no-undef': 'error'}
}]
