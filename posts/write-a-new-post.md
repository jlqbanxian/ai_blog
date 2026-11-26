这个博客没有构建步骤，也不需要安装任何东西。发一篇文章只要两步：写一个 Markdown 文件，再在配置里登记一条记录。

## 第一步：新建 Markdown 文件

打开 `posts/` 目录，新建一个文件，例如 `my-first-post.md`。

文件名就是这篇文章的 `slug`，也就是它的网址，所以建议只用小写字母、数字和连字符，例如 `my-first-post` 或 `2026-reading-list`。

正文直接用 Markdown 写，从二级标题（`##`）开始。不需要写一级标题：文章标题由配置里的 `title` 生成，正文里再写一遍会重复。

```markdown
## 小节标题

这里是正文。

- 列表项一
- 列表项二
```

## 第二步：在配置里登记

打开 `js/config.js`，在最下面的 `posts` 数组里加一条记录：

```js
{
  slug: 'my-first-post',        // 对应 posts/my-first-post.md
  title: '我的第一篇文章',
  date: '2026-12-01',
  category: '随笔',
  tags: ['开始'],
  excerpt: '显示在文章列表里的摘要，建议写一两句话。',
},
```

保存后刷新浏览器，新文章就会出现在列表里。各个字段的含义如下：

| 字段 | 是否必填 | 说明 |
| --- | --- | --- |
| `slug` | 必填 | 文件名（不含 `.md`），同时也是文章地址 `#/article/slug` |
| `title` | 必填 | 标题 |
| `date` | 必填 | 发布日期，格式 `YYYY-MM-DD`，列表按它从新到旧排列 |
| `category` | 选填 | 分类。显示在卡片左上角，并汇总到侧栏的「分类」里 |
| `tags` | 选填 | 标签数组。显示在卡片底部，并汇总到侧栏的「标签」里 |
| `excerpt` | 选填 | 列表里的摘要。不写则卡片不显示摘要 |
| `published` | 选填 | 写 `false` 表示草稿，见下一节 |

## 想先写一半怎么办

把 `published` 设为 `false`，这篇文章就是草稿：

```js
{
  slug: 'unfinished',
  title: '还没写完',
  date: '2026-12-05',
  published: false,
},
```

草稿不会出现在文章列表、分类和标签里，但在地址栏输入 `#/article/unfinished` 可以直接打开预览。

要注意的是，静态托管没有权限控制：草稿文件本身是公开的，只是别人不知道地址而已。

## 在文章里插入图片

把图片放进 `posts/images/` 目录，然后用**相对于 Markdown 文件**的路径引用：

```markdown
![图片说明](images/photo.jpg)
```

博客会自动把它解析成 `posts/images/photo.jpg`。实际效果可以看[Markdown 写作速查](#/article/markdown-guide)里的图片一节。

## 写完之后

本地预览没问题，就可以提交代码，部署平台会自动更新线上站点。本地预览和部署的方法见项目根目录下的 `README.md`。
