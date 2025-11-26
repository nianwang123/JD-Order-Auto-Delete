// ==UserScript==
// @name         京东回收站订单自动删除
// @namespace    http://tampermonkey.net/
// @version      1.0
// @description  按时间顺序自动删除订单：3个月内→今年内→2025→2024→...→2014前
// @author       念往大大
// @match        https://order.jd.com/center/recycle.action*
// @grant        none
// @run-at       document-end
// ==/UserScript==

(function() {
    'use strict';

    let totalDeleted = 0;
    let isProcessing = false;
    let currentTypeIndex = 0;
    let pageLoadTimer = null;

    // 删除顺序配置（年份可增加）
    const deleteSequence = [
        { name: '三个月内订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=1&s=4096#none' },
        { name: '今年内订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2&s=4096#none' },
        { name: '2025年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2025&s=4096#none' },
        { name: '2024年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2024&s=4096#none' },
        { name: '2023年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2023&s=4096#none' },
        { name: '2022年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2022&s=4096#none' },
        { name: '2021年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2021&s=4096#none' },
        { name: '2020年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2020&s=4096#none' },
        { name: '2019年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2019&s=4096#none' },
        { name: '2018年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2018&s=4096#none' },
        { name: '2017年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2017&s=4096#none' },
        { name: '2016年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2016&s=4096#none' },
        { name: '2015年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2015&s=4096#none' },
        { name: '2014年订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=2014&s=4096#none' },
        { name: '2014年前订单', url: 'https://order.jd.com/center/recycle.action?search=0&d=3&s=4096#none' }
    ];

    // 创建进度显示面板
    function createProgressPanel() {
        const panel = $(`
            <div id="progressPanel" style="
                position: fixed;
                top: 20px;
                right: 20px;
                background: #fff;
                padding: 20px;
                border: 2px solid #1890ff;
                border-radius: 8px;
                z-index: 10001;
                box-shadow: 0 4px 12px rgba(0,0,0,0.15);
                font-family: 'Microsoft YaHei', sans-serif;
                min-width: 300px;
                max-width: 400px;
            ">
                <div style="color: #1890ff; font-size: 16px; font-weight: bold; margin-bottom: 15px;">
                    🗑️ 京东订单自动删除
                </div>
                <div style="margin-bottom: 8px; display: flex; justify-content: space-between;">
                    <span style="color: #666;">当前类型:</span>
                    <span id="currentType" style="color: #1890ff; font-weight: bold;">${getCurrentTypeName()}</span>
                </div>
                <div style="margin-bottom: 8px; display: flex; justify-content: space-between;">
                    <span style="color: #666;">已删除订单:</span>
                    <span id="deletedCount" style="color: #52c41a; font-weight: bold;">0</span>
                </div>
                <div style="margin-bottom: 8px; display: flex; justify-content: space-between;">
                    <span style="color: #666;">当前页面:</span>
                    <span id="pageStatus" style="color: #faad14; font-weight: bold;">等待页面加载...</span>
                </div>
                <div style="margin-bottom: 15px;">
                    <span style="color: #666;">状态:</span>
                    <span id="statusText" style="color: #faad14; font-weight: bold;">初始化中...</span>
                </div>
                <div style="background: #f5f5f5; border-radius: 4px; height: 8px; margin-bottom: 15px; overflow: hidden;">
                    <div id="progressBar" style="background: #52c41a; height: 100%; width: 0%; transition: width 0.3s;"></div>
                </div>
                <div style="display: flex; gap: 10px;">
                    <button id="stopBtn" style="
                        background: #ff4d4f;
                        color: white;
                        border: none;
                        padding: 8px 16px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 12px;
                        flex: 1;
                    ">停止删除</button>
                    <button id="pauseBtn" style="
                        background: #faad14;
                        color: white;
                        border: none;
                        padding: 8px 16px;
                        border-radius: 4px;
                        cursor: pointer;
                        font-size: 12px;
                        flex: 1;
                    ">暂停</button>
                </div>
            </div>
        `);

        $('body').append(panel);

        $('#stopBtn').click(function() {
            isProcessing = false;
            if (pageLoadTimer) clearTimeout(pageLoadTimer);
            $('#statusText').text('已停止').css('color', '#ff4d4f');
            console.log('❌ 用户停止了自动删除');
        });

        $('#pauseBtn').click(function() {
            isProcessing = !isProcessing;
            if (isProcessing) {
                $('#statusText').text('继续删除...').css('color', '#1890ff');
                $('#pauseBtn').text('暂停');
                checkAndProcessPage();
            } else {
                $('#statusText').text('已暂停').css('color', '#faad14');
                $('#pauseBtn').text('继续');
            }
        });
    }

    // 获取当前处理的类型名称
    function getCurrentTypeName() {
        const currentUrl = window.location.href;
        for (const type of deleteSequence) {
            if (currentUrl.includes(type.url.split('?')[1].split('#')[0])) {
                return type.name;
            }
        }
        return '未知类型';
    }

    // 获取当前类型在序列中的索引
    function getCurrentTypeIndex() {
        const currentUrl = window.location.href;
        for (let i = 0; i < deleteSequence.length; i++) {
            if (currentUrl.includes(deleteSequence[i].url.split('?')[1].split('#')[0])) {
                return i;
            }
        }
        return -1;
    }

    // 更新进度显示
    function updateProgress() {
        $('#deletedCount').text(totalDeleted);
        $('#currentType').text(getCurrentTypeName());

        const $orders = $('a.order-del');
        $('#pageStatus').text(`本页剩余: ${$orders.length}个`);

        if ($orders.length > 0) {
            const progress = Math.max(0, 100 - ($orders.length * 10));
            $('#progressBar').css('width', progress + '%');
        }
    }

    // 检查并处理页面
    function checkAndProcessPage() {
        if (!isProcessing) return;

        // 清除之前的定时器
        if (pageLoadTimer) clearTimeout(pageLoadTimer);

        // 等待页面完全加载
        pageLoadTimer = setTimeout(() => {
            const $orders = $('a.order-del');
            const currentType = getCurrentTypeName();
            const currentIndex = getCurrentTypeIndex();

            console.log(`📄 页面加载完成: ${currentType}, 订单数量: ${$orders.length}`);
            $('#statusText').text(`检测到 ${$orders.length} 个订单`);
            updateProgress();

            if ($orders.length === 0) {
                // 当前类型没有订单，切换到下一个类型
                console.log(`📭 ${currentType} 无订单，准备切换到下一个类型`);
                switchToNextType();
            } else {
                // 有订单，开始处理
                processCurrentPage();
            }
        }, 3000); // 等待3秒确保页面完全加载
    }

    // 处理当前页面
    function processCurrentPage() {
        if (!isProcessing) return;

        const $orders = $('a.order-del');
        const currentType = getCurrentTypeName();

        console.log(`🔄 开始处理: ${currentType}, 共${$orders.length}个订单`);
        $('#statusText').text(`删除中... (${$orders.length}个)`);

        let processed = 0;
        let successCount = 0;

        $orders.each(function(index) {
            setTimeout(() => {
                if (!isProcessing) return;

                const $order = $(this);
                const orderId = $order.attr('_orderid');
                const passKey = $order.attr('_passkey');

                if (orderId && passKey) {
                    const deleteUrl = `https://order.jd.com/lazy/deleteOrder.action?orderId=${orderId}&PassKey=${passKey}&_=${new Date().getTime()}`;

                    $.ajax({
                        type: "GET",
                        url: deleteUrl,
                        dataType: "jsonp",
                        jsonp: "callback",
                        success: () => {
                            totalDeleted++;
                            successCount++;
                            processed++;
                            updateProgress();
                            console.log(`✅ 删除成功: ${orderId} (总计: ${totalDeleted})`);
                            $order.closest('tr').fadeOut();

                            if (processed === $orders.length) {
                                console.log('✅ 本页订单处理完成，等待刷新...');
                                $('#statusText').text('本页完成，刷新检测...');

                                // 等待更长时间后刷新
                                setTimeout(() => {
                                    location.reload();
                                }, 4000);
                            }
                        },
                        error: () => {
                            processed++;
                            console.log(`❌ 删除失败: ${orderId}`);

                            if (processed === $orders.length) {
                                $('#statusText').text('本页完成，刷新检测...');
                                setTimeout(() => {
                                    location.reload();
                                }, 4000);
                            }
                        }
                    });
                } else {
                    processed++;
                    if (processed === $orders.length) {
                        setTimeout(() => {
                            location.reload();
                        }, 4000);
                    }
                }
            }, index * 300); // 间隔0.3秒，这里是设置删除订单的速度，0.3秒删除一个订单
        });
    }

    // 切换到下一个类型
    function switchToNextType() {
        const currentIndex = getCurrentTypeIndex();

        if (currentIndex === -1) {
            console.log('❓ 未知页面类型，跳转到第一个类型');
            window.location.href = deleteSequence[0].url;
            return;
        }

        // 如果是最后一个类型，完成处理
        if (currentIndex === deleteSequence.length - 1) {
            console.log('🎉 所有类型订单处理完成！');
            $('#statusText').text('全部完成!').css('color', '#52c41a');
            $('#pageStatus').text('所有类型已完成');
            isProcessing = false;
            return;
        }

        // 跳转到下一个类型
        const nextType = deleteSequence[currentIndex + 1];
        console.log(`🔄 切换到下一个类型: ${nextType.name}`);
        $('#statusText').text(`切换到: ${nextType.name}`);
        $('#pageStatus').text('准备跳转...');

        // 增加跳转延迟，确保当前页面稳定
        setTimeout(() => {
            console.log(`📍 正在跳转到: ${nextType.name}`);
            window.location.href = nextType.url;
        }, 3000);
    }

    // 初始化
    function init() {
        if (window.jQuery) {
            createProgressPanel();

            // 设置当前类型索引
            currentTypeIndex = getCurrentTypeIndex();
            if (currentTypeIndex === -1) currentTypeIndex = 0;

            console.log(`🎯 初始类型索引: ${currentTypeIndex}, 类型: ${getCurrentTypeName()}`);

            // 页面加载完成后开始处理
            $(document).ready(function() {
                console.log('📄 文档加载完成，等待页面稳定...');
                $('#statusText').text('页面加载中...');

                // 延长等待时间，确保所有元素加载完成
                setTimeout(() => {
                    isProcessing = true;
                    checkAndProcessPage();
                }, 2000);
            });

        } else {
            setTimeout(init, 500);
        }
    }

    // 启动
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }

})();