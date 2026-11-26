这篇速查列出了写博客时常用的 Markdown 语法：先看写法，紧接着就是它在这个博客里的实际效果。

## 标题

```markdown
## 二级标题
### 三级标题
#### 四级标题
```

### 三级标题的效果

#### 四级标题的效果

正文里一般用到四级标题就足够了。一级标题留给文章标题使用，请不要在正文里写。

## 文字样式

```markdown
**加粗**、*斜体*、~~删除线~~、`行内代码`，以及 <mark>高亮</mark>。
```

**加粗**、*斜体*、~~删除线~~、`行内代码`，以及 <mark>高亮</mark>。

最后的高亮用的是 HTML 标签——Markdown 里可以直接写 HTML。

另外，在这个博客里单独一个换行就会换行显示，
不需要像标准 Markdown 那样在行尾留两个空格。

## 列表

无序列表、有序列表和任务列表：

```markdown
- 无序列表项
  - 嵌套的列表项
- 另一个列表项

1. 有序列表项
2. 第二项

- [x] 已经做完的事
- [ ] 还没做的事
```

- 无序列表项
  - 嵌套的列表项
- 另一个列表项

1. 有序列表项
2. 第二项

- [x] 已经做完的事
- [ ] 还没做的事

## 引用

```markdown
> 引用一段话，适合放摘录、提示或者强调。
>
> 引用可以有很多段。
```

> 引用一段话，适合放摘录、提示或者强调。
>
> 引用可以有很多段。

## 链接

```markdown
[站内链接](#/article/write-a-new-post)和[站外链接](https://www.markdownguide.org/)。
```

[站内链接](#/article/write-a-new-post)和[站外链接](https://www.markdownguide.org/)。站外链接会自动在新标签页打开。

## 代码

行内代码用反引号包起来：`npm install`。

一段代码用三个反引号包起来，并在第一行写上语言名，这样就会有语法高亮：

````markdown
```js
function greet(name) {
  return `你好，${name}！`;
}
```
````

```js
// JavaScript
function greet(name) {
  return `你好，${name}！`;
}
```

其它常见的语言同样支持：

```python
# Python
def fibonacci(n):
    a, b = 0, 1
    for _ in range(n):
        a, b = b, a + b
    return a
```

```bash
# 在项目目录启动一个本地服务器
python -m http.server 8000
```

```json
{
  "name": "my-blog",
  "keywords": ["markdown", "blog"]
}
```

## 表格

```markdown
| 快捷键 | 说明 |
| --- | --- |
| `Ctrl + S` | 保存 |
| `Ctrl + Shift + P` | 打开命令面板 |
```

| 快捷键 | 说明 |
| --- | --- |
| `Ctrl + S` | 保存 |
| `Ctrl + Shift + P` | 打开命令面板 |

表格比屏幕宽的时候，表格自己会出现横向滚动条，页面整体不会被撑宽。

## 图片

```markdown
![图片说明](images/sample.svg)
```

![一张示例图片](images/sample.svg)

图片放在 `posts/images/` 目录下，用相对于 Markdown 文件的路径引用，博客会自动补全前面的目录。

## 分隔线

```markdown
---
```

---

## 写作时需要注意的几点

- 正文从二级标题 `##` 开始，不要写一级标题。
- 文件保存为 **UTF-8 编码**，否则中文可能显示成乱码。
- 列表、分类和标签的汇总都是自动的：在配置里写好 `category` 和 `tags` 就会出现在侧栏里，不需要另外维护。
- 更完整的语法说明可以参考 [Markdown Guide](https://www.markdownguide.org/basic-syntax/)。
