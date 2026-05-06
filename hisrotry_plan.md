# week 8(04/20-04/24)
## TODO
- [x] 完成大论文格式检查，维护提交申请 
- [x] 学习md的各种增强和变体 # [outcome](/opt/career_line/work_logs/markdown_variants/00_README.md)
- [x] 总结ragflow功能清单 # [outcome](/opt/projects/rag-knowledge_base/llm-wiki/wikis/ragflow-docs/output/ragflow-feature-introduction-checklist.md)
- [x] ragflow功能拆分、使用/维护角色、平台与管理，完善知识库构建方案，沟通同步 # 仅提供知识存储能力，文档格式转换/切块均在外部实现，召回功能使用内置还是外挂待评估
- [x] 完成测试用例04/16会议待办项
    - [x] 当前仓库评估
    - [x] 跟进交流会议（4月21日 周二 14:00 - 15:00）
    - [x] 项目结构优化(skill过重，进行流程拆分，结果的流程保证)
    - [ ] ~~repo/reference中使用到的文件格式转化（X->.md）~~ # 交由测试组处理，后续有需要再跟进支持
- [ ] 研究mintify架构和功能 # 已顺延至next week
- [ ] 研究openviking架构和功能 # 已顺延至next week
- [ ] 服务器部署ragflow # 已顺延至next week
    - [ ] 等待资源分配
- [x] minerU，chunking接入ragflow，二次前后端开发
    - [x] 等待minerU接口文档
    - [x] 一期开发：支持minerU接口以及markdown_chunk到当前源码，前端同步ui选项
    - [x] 评估一期开发完成度及功能可用性 # [dev_log](/opt/projects/ragflow/docs/custom_develop/dev_logs/2026-04-21_external_pipeline_implementation.md)
    - [x] 一期补充开发：功能选择性开放&角色管理与权限划分
    - [x] 重建镜像，验证功能
    - [x] API包装 # [API文件地址](/opt/projects/ragflow/docs/custom_develop/ragflow_api_collection.json)
    - [x] MCP包装 # [MCP接口文档](/opt/projects/ragflow/docs/custom_develop/mcp_server_guide.md)
- [x] MCP功能二次开发：新增知识库列表/文件列表/鼓励metadata的填写，优化metadata的使用
- [x] 调研cli agent（cursor/cc/codex替代品，功能和成本两方面考虑） # 暂时考虑codebuddy/trea，已完成MCP服务验证
- [ ] rag性能测试：基于公开数据集测试 HF/Kaggle/ # 已顺延至next week
    - [x] 构建测试计划 # [计划文档](/opt/projects/ragflow/.cursor/plans/ragflow_自动化性能测试.plan.md)
    - [ ] 实施计划，统计评估数据 # 

# week 9(04/27-04/30) 
## inherit form lastweek
- [ ] 服务器部署ragflow
    - [ ] 等待资源分配
- [ ] rag性能测试：基于公开数据集测试 HF/Kaggle/
    - [x] 构建测试计划 # [计划文档](/opt/projects/ragflow/.cursor/plans/ragflow_自动化性能测试.plan.md)
    - [ ] 实施计划，统计评估数据 # 
- [ ] 研究mintify架构和功能
- [ ] 研究openviking架构和功能
## new task
- [ ] 个人日程/任务管理系统
- [ ] ragflow持续优化
    - [ ] 前端界面外部解析下所有参数增加“参数说明”
    - [ ] 数据备份与安全管理